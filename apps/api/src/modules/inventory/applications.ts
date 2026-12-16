import {
  applicationLabel,
  canSeePrices,
  type ImportApplicationsInput,
  type ImportEquivalencesInput,
  type ImportResult,
  type LinkEquivalentsInput,
  type PartApplication,
  type PartApplicationInput,
  type PartApplicationsInput,
  partNumberKey,
} from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import { fieldError, PART_AUDIT_ENTITY, toSummary } from './helpers.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { InventoryContext } from './context.ts'

/** A qué vehículos le queda cada refacción (aplicaciones), equivalencias e importación CSV. */
export function createApplications(ctx: InventoryContext) {
  const { repo, vehicles, inTransaction, defaultPriceList, getPartRow, forVehicle } = ctx

  async function listApplications(actor: SessionUser, id: string): Promise<PartApplication[]> {
    await getPartRow(actor, id)
    const rows = await repo.listApplications(actor.workshopId, id)
    const models = new Map((await vehicles.models(actor, [...new Set(rows.map((r) => r.modelId))])).map((m) => [m.id, m]))
    return rows
      .map((r) => ({
        id: r.id,
        modelId: r.modelId,
        makeName: models.get(r.modelId)?.makeName ?? '',
        modelName: models.get(r.modelId)?.name ?? '',
        yearFrom: r.yearFrom,
        yearTo: r.yearTo,
        note: r.note,
      }))
      .sort((a, b) => applicationLabel(a).localeCompare(applicationLabel(b), 'es'))
  }

  /**
   * Liga refacciones como equivalentes: todas reciben como referencia el
   * número de parte de la primera que lo tenga (en el orden en que vienen).
   */
  async function linkEquivalents(actor: SessionUser, { partIds }: LinkEquivalentsInput) {
    const ids = [...new Set(partIds)]
    await inTransaction(async (unit) => {
      const rows = await unit.repo.getPartSummaries(actor.workshopId, ids, (await defaultPriceList(actor.workshopId)).id)
      if (rows.length !== ids.length) throw new BusinessError(400, 'Alguna refacción no existe')
      const byId = new Map(rows.map((r) => [r.part.id, r]))
      const anchor = ids.map((id) => byId.get(id)!).find((r) => r.part.partNumber)
      if (!anchor) throw new BusinessError(400, 'Ninguna tiene número de parte: captura al menos uno para ligarlas')
      for (const id of ids) {
        if (id === anchor.part.id) continue
        await unit.repo.addReference(actor.workshopId, id, {
          kind: anchor.part.origin === 'original' ? 'oe' : 'alt',
          brandName: anchor.brandName,
          number: anchor.part.partNumber!,
          numberKey: anchor.part.partNumberKey!,
        })
        await unit.repo.refreshSearchText(actor.workshopId, { partId: id })
        await unit.audit.record(actor, {
          entityType: PART_AUDIT_ENTITY,
          entityId: id,
          action: 'equivalent_linked',
          data: { partId: anchor.part.id },
        })
      }
    })
  }

  return {
    listApplications,

    /** Reemplaza las aplicaciones capturadas de la refacción. Los modelos deben existir. */
    async setApplications(actor: SessionUser, id: string, { applications }: PartApplicationsInput) {
      const found = new Set((await vehicles.models(actor, [...new Set(applications.map((a) => a.modelId))])).map((m) => m.id))
      applications.forEach((a, i) => {
        if (!found.has(a.modelId)) throw fieldError(`applications.${i}.modelId`, 'Modelo no encontrado')
      })
      await inTransaction(async (unit) => {
        await getPartRow(actor, id, unit)
        await unit.repo.replaceApplications(actor.workshopId, id, applications)
        await unit.audit.record(actor, {
          entityType: PART_AUDIT_ENTITY,
          entityId: id,
          action: 'applications_updated',
          data: { count: applications.length },
        })
      })
      return listApplications(actor, id)
    },

    /**
     * Refacciones para un vehículo: las capturadas para su modelo y año, y
     * después sus equivalentes (que nadie capturó, pero comparten número).
     */
    forVehicle,

    /** Refacciones que tienen ese número (para preguntar si son equivalentes al dar de alta). */
    async byNumber(actor: SessionUser, number: string, excludeId?: string) {
      const key = partNumberKey(number)
      if (!key) return []
      const ids = (await repo.partIdsWithKey(actor.workshopId, key)).filter((id) => id !== excludeId)
      const listId = (await defaultPriceList(actor.workshopId)).id
      return (await repo.getPartSummaries(actor.workshopId, ids, listId)).map((r) => toSummary(r, canSeePrices(actor.role)))
    },

    linkEquivalents,

    /** Deja de considerar equivalentes a dos refacciones (quita el número que comparten). */
    async unlinkEquivalent(actor: SessionUser, id: string, otherId: string) {
      await inTransaction(async (unit) => {
        await getPartRow(actor, id, unit)
        await getPartRow(actor, otherId, unit)
        await unit.repo.removeSharedReferences(actor.workshopId, id, otherId)
        await unit.repo.refreshSearchText(actor.workshopId, { partId: id })
        await unit.repo.refreshSearchText(actor.workshopId, { partId: otherId })
      })
    },

    /** Agrega una aplicación (desde la orden, la consulta por vehículo o la refacción). */
    async addApplication(actor: SessionUser, id: string, input: PartApplicationInput) {
      if (!(await vehicles.models(actor, [input.modelId])).length) throw fieldError('modelId', 'Modelo no encontrado')
      await inTransaction(async (unit) => {
        await getPartRow(actor, id, unit)
        await unit.repo.addApplication(actor.workshopId, id, input)
      })
      return listApplications(actor, id)
    },

    async removeApplication(actor: SessionUser, id: string, applicationId: string) {
      if (!(await repo.deleteApplication(actor.workshopId, id, applicationId))) throw notFound('Aplicación')
      return listApplications(actor, id)
    },

    /** Importa aplicaciones (CSV). Valida todo antes; guarda los renglones válidos. */
    async importApplications(actor: SessionUser, { rows }: ImportApplicationsInput): Promise<ImportResult> {
      const errors: ImportResult['errors'] = []
      const valid: { partId: string; make: string; model: string; yearFrom: number | null; yearTo: number | null; note: string | null }[] = []
      for (const [i, r] of rows.entries()) {
        const found = await repo.findByCodeOrNumber(actor.workshopId, r.part)
        if (found.length !== 1) {
          errors.push({ row: i + 1, message: found.length ? `"${r.part}" es ambiguo (varias marcas): usa el código` : `No existe la refacción "${r.part}"` })
          continue
        }
        if (r.yearFrom && r.yearTo && r.yearFrom > r.yearTo) {
          errors.push({ row: i + 1, message: 'El año final es menor al inicial' })
          continue
        }
        valid.push({ partId: found[0]!.id, make: r.make, model: r.model, yearFrom: r.yearFrom, yearTo: r.yearTo, note: r.note })
      }
      await inTransaction(async (unit) => {
        for (const v of valid) {
          const model = await vehicles.resolveModel(actor, v.make, v.model)
          await unit.repo.addApplication(actor.workshopId, v.partId, { modelId: model.id, yearFrom: v.yearFrom, yearTo: v.yearTo, note: v.note })
        }
      })
      return { imported: valid.length, errors }
    },

    /** Importa equivalencias (CSV): cada renglón liga dos refacciones. */
    async importEquivalences(actor: SessionUser, { rows }: ImportEquivalencesInput): Promise<ImportResult> {
      const errors: ImportResult['errors'] = []
      let imported = 0
      for (const [i, r] of rows.entries()) {
        const [a, b] = await Promise.all([repo.findByCodeOrNumber(actor.workshopId, r.a), repo.findByCodeOrNumber(actor.workshopId, r.b)])
        const bad = [[r.a, a], [r.b, b]].find(([, f]) => (f as unknown[]).length !== 1) as [string, unknown[]] | undefined
        if (bad) {
          errors.push({ row: i + 1, message: bad[1].length ? `"${bad[0]}" es ambiguo: usa el código` : `No existe la refacción "${bad[0]}"` })
          continue
        }
        try {
          await linkEquivalents(actor, { partIds: [a[0]!.id, b[0]!.id] })
          imported++
        } catch (err) {
          errors.push({ row: i + 1, message: err instanceof BusinessError ? err.message : 'Error al ligar' })
        }
      }
      return { imported, errors }
    },
  }
}

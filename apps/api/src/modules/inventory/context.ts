import type { PartRow } from '@erp/db'
import { type Part, type PartsForVehicleQuery, type VehiclePart, can } from '@erp/shared'
import { notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import { toSummary } from './helpers.ts'
import type { PartSummaryRow } from './repo.ts'
import type { InventoryDeps, InventoryUnit } from './service.ts'

/**
 * Consultas que comparten las partes del inventario (refacciones, aplicaciones,
 * entradas): la lista de precios por defecto, la refacción completa, nombres de
 * usuarios y proveedores, y las refacciones que le quedan a un vehículo.
 */
export function createInventoryContext(deps: InventoryDeps) {
  const { repo, audit, users, vehicles, orders, suppliers } = deps

  async function defaultPriceList(workshopId: string) {
    const lists = await repo.listPriceLists(workshopId)
    return lists.find((l) => l.isDefault) ?? lists[0]!
  }

  async function getPartRow(actor: SessionUser, id: string, unit: InventoryUnit = { repo, audit }) {
    const row = await unit.repo.getPart(actor.workshopId, id)
    if (!row) throw notFound('Refacción')
    return row
  }

  async function toPart(actor: SessionUser, row: PartRow, unit: InventoryUnit = { repo, audit }): Promise<Part> {
    const show = can(actor.role, 'prices.see')
    const list = await defaultPriceList(actor.workshopId)
    const [[summary], refs, prices] = await Promise.all([
      unit.repo.getPartSummaries(actor.workshopId, [row.id], list.id),
      unit.repo.listReferences(actor.workshopId, row.id),
      show ? unit.repo.listPrices(actor.workshopId, row.id) : Promise.resolve([]),
    ])
    return {
      ...toSummary(summary!, show),
      barcode: row.barcode,
      satProductKey: row.satProductKey,
      satUnitKey: row.satUnitKey,
      notes: row.notes,
      references: refs.map((r) => ({ id: r.id, kind: r.kind, brandName: r.brandName, number: r.number })),
      prices: prices.map(({ price, listName }) => ({
        priceListId: price.priceListId,
        priceListName: listName,
        marginPercent: price.marginPercent,
        price: price.price,
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  async function getPart(actor: SessionUser, id: string) {
    return toPart(actor, await getPartRow(actor, id))
  }

  /**
   * Refacciones para un vehículo (registrado o por modelo y año): las
   * capturadas para su modelo y año, las que ya se le pusieron a ese modelo en
   * órdenes terminadas (las más usadas primero) y después sus equivalentes.
   */
  async function forVehicle(actor: SessionUser, q: PartsForVehicleQuery): Promise<VehiclePart[]> {
    const { modelId, year } = q.vehicleId ? await vehicles.vehicle(actor, q.vehicleId) : { modelId: q.modelId!, year: q.year ?? null }
    const listId = q.priceListId ?? (await defaultPriceList(actor.workshopId)).id
    const [apps, usage] = await Promise.all([repo.applicationsFor(actor.workshopId, modelId, year), orders.usageForModel(actor, modelId)])
    const notes = new Map(apps.map((a) => [a.partId, a.note]))
    const used = new Map(usage.map(({ partId, ...u }) => [partId, u]))
    const show = can(actor.role, 'prices.see')
    const summaries = new Map(
      (await repo.getPartSummaries(actor.workshopId, [...new Set([...notes.keys(), ...used.keys()])], listId))
        .filter((r) => r.part.active)
        .map((r) => [r.part.id, r]),
    )
    const direct = [...notes.keys()].flatMap((id) => summaries.get(id) ?? [])
    const byUse = [...used.keys()].filter((id) => !notes.has(id)).flatMap((id) => summaries.get(id) ?? [])
    byUse.sort((a, b) => used.get(b.part.id)!.times - used.get(a.part.id)!.times)
    const seen = new Set([...direct, ...byUse].map((r) => r.part.id))
    const equivalents: PartSummaryRow[] = []
    for (const r of [...direct, ...byUse]) {
      for (const e of await repo.equivalents(actor.workshopId, r.part.id, listId)) {
        if (!seen.has(e.part.id) && e.part.active) {
          seen.add(e.part.id)
          equivalents.push(e)
        }
      }
    }
    const usageOf = (id: string) => used.get(id) ?? null
    const all: VehiclePart[] = [
      ...direct.map((r) => ({ ...toSummary(r, show), fit: 'application' as const, note: notes.get(r.part.id) ?? null, usage: usageOf(r.part.id) })),
      ...byUse.map((r) => ({ ...toSummary(r, show), fit: 'used' as const, note: null, usage: usageOf(r.part.id) })),
      ...equivalents.map((r) => ({ ...toSummary(r, show), fit: 'equivalent' as const, note: null, usage: null })),
    ]
    return q.categoryId ? all.filter((p) => p.category?.id === q.categoryId) : all
  }

  async function supplierNamesOf(actor: SessionUser, ids: string[]) {
    return new Map((await suppliers.names(actor, [...new Set(ids)])).map((x) => [x.id, x.name]))
  }

  async function namesOf(actor: SessionUser, ids: (string | null)[]) {
    const list = await users.getNames(actor, ids.filter((x): x is string => Boolean(x)))
    return new Map(list.map((u) => [u.id, u.name]))
  }

  return { ...deps, defaultPriceList, getPartRow, toPart, getPart, forVehicle, supplierNamesOf, namesOf }
}

export type InventoryContext = ReturnType<typeof createInventoryContext>

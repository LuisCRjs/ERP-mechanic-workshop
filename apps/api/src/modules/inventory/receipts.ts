import {
  type CfdiMatch,
  type CfdiMatchInput,
  costAmount,
  formatReceiptNumber,
  parseReceiptNumber,
  purchaseTotal,
  type Receipt,
  type ReceiptInput,
  RECEIPTS_PER_PAGE,
  type SearchReceiptsInput,
  can,
} from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import { fieldError, PART_AUDIT_ENTITY, RECEIPT_AUDIT_ENTITY, toReceiptSummary, toSummary } from './helpers.ts'
import type { CreditSource } from '../suppliers/debt.ts'
import type { InventoryRepo } from './repo.ts'
import type { InventoryUnit } from './service.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { InventoryContext } from './context.ts'

/** Entradas (compras): borrador → aplicada → cancelada, lectura del XML del CFDI y facturas a crédito. */
export function createReceipts(ctx: InventoryContext) {
  const { repo, audit, suppliers, inTransaction, defaultPriceList, namesOf, supplierNamesOf } = ctx

  /** Un mismo CFDI (folio fiscal) no se captura en dos entradas vigentes. */
  async function checkCfdi(actor: SessionUser, unit: InventoryUnit, uuid: string | null | undefined, excludeId?: string) {
    if (!uuid) return
    const dup = await unit.repo.receiptByCfdiUuid(actor.workshopId, uuid, excludeId)
    if (dup) throw fieldError('cfdiUuid', `Esa factura ya se capturó en la entrada ${formatReceiptNumber(dup.number)}`, 409)
  }

  /** Recuerda la clave del proveedor de cada refacción que la trae (vino de su XML). */
  async function rememberSupplierCodes(actor: SessionUser, unit: InventoryUnit, input: ReceiptInput) {
    for (const l of input.lines) {
      if (l.supplierCode) await unit.repo.upsertPartSupplier(actor.workshopId, l.partId, { supplierId: input.supplierId, supplierCode: l.supplierCode })
    }
  }

  /** El proveedor debe existir; si es nuevo en la entrada, además estar activo. */
  async function checkSupplier(actor: SessionUser, supplierId: string, previous: string | null) {
    const found = await suppliers.get(actor, supplierId)
    if (!found) throw fieldError('supplierId', 'Proveedor no encontrado')
    if (!found.active && supplierId !== previous) throw fieldError('supplierId', `${found.name} está inactivo`)
  }

  async function toReceipt(actor: SessionUser, id: string, unit: InventoryUnit = { repo, audit }): Promise<Receipt> {
    const row = await unit.repo.getReceipt(actor.workshopId, id)
    if (!row) throw notFound('Entrada')
    const r = row.receipt
    const [lines, names, supplierNames] = await Promise.all([
      unit.repo.listReceiptLines(actor.workshopId, id),
      namesOf(actor, [r.createdById, r.appliedById, r.cancelledById]),
      supplierNamesOf(actor, [r.supplierId]),
    ])
    const who = (userId: string | null) => (userId ? { id: userId, name: names.get(userId) ?? 'Usuario eliminado' } : null)
    return {
      ...toReceiptSummary(row, supplierNames),
      notes: r.notes,
      lines: lines.map(({ line, part, brandName }) => ({
        id: line.id,
        part: {
          id: part.id,
          code: part.code,
          name: part.name,
          brandName,
          partNumber: part.partNumber,
          unit: part.unit,
        },
        quantity: line.quantity,
        unitCost: line.unitCost,
        amount: costAmount(line.quantity, line.unitCost),
      })),
      createdBy: who(r.createdById)!,
      appliedBy: who(r.appliedById),
      appliedAt: r.appliedAt,
      cancelledBy: who(r.cancelledById),
      cancelledAt: r.cancelledAt,
      cancelReason: r.cancelReason,
      updatedAt: r.updatedAt,
    }
  }

  /** Las refacciones de la entrada deben existir y estar activas. */
  async function validateLines(actor: SessionUser, unit: InventoryUnit, input: ReceiptInput) {
    const ids = [...new Set(input.lines.map((l) => l.partId))]
    const found = new Map(
      (await unit.repo.getPartSummaries(actor.workshopId, ids, (await defaultPriceList(actor.workshopId)).id)).map((r) => [
        r.part.id,
        r.part,
      ]),
    )
    input.lines.forEach((l, i) => {
      const part = found.get(l.partId)
      if (!part) throw fieldError(`lines.${i}.partId`, 'Refacción no encontrada')
      if (!part.active) throw fieldError(`lines.${i}.partId`, `${part.name} está inactiva`)
    })
  }

  /** Bloquea la entrada y verifica que esté en el estado esperado. */
  async function lockReceipt(actor: SessionUser, unit: InventoryUnit, id: string, status: 'draft' | 'applied') {
    const row = await unit.repo.getReceipt(actor.workshopId, id, { lock: true })
    if (!row) throw notFound('Entrada')
    if (row.receipt.status !== status) {
      throw new BusinessError(
        409,
        status === 'draft'
          ? `La entrada ${formatReceiptNumber(row.receipt.number)} ya fue aplicada o cancelada`
          : `Solo se puede cancelar una entrada aplicada`,
      )
    }
    return row.receipt
  }

  /** Cambia el último costo (y los precios con margen) y lo registra en la bitácora. */
  async function changeCost(actor: SessionUser, unit: InventoryUnit, partId: string, to: string, receiptId: string) {
    const part = (await unit.repo.getPart(actor.workshopId, partId, { lock: true }))!
    if (part.lastCost === to) return
    await unit.repo.setLastCost(actor.workshopId, partId, to)
    await unit.audit.record(actor, {
      entityType: PART_AUDIT_ENTITY,
      entityId: partId,
      action: 'cost_changed',
      data: { from: part.lastCost, to, receiptId },
    })
  }

  return {
    async searchReceipts(actor: SessionUser, { q, status, supplierId, page = 1 }: SearchReceiptsInput) {
      const perPage = RECEIPTS_PER_PAGE
      const { items, total } = await repo.searchReceipts(actor.workshopId, {
        q: q || undefined,
        number: q ? parseReceiptNumber(q) : null,
        matchSupplierIds: q ? await suppliers.searchIds(actor, q) : [],
        supplierId,
        status,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      const names = await supplierNamesOf(actor, items.map((i) => i.receipt.supplierId))
      return { items: items.map((i) => toReceiptSummary(i, names)), total, page, perPage }
    },

    async getReceipt(actor: SessionUser, id: string) {
      return toReceipt(actor, id)
    },

    /** Crea la entrada en borrador: todavía no afecta existencias. */
    async createReceipt(actor: SessionUser, input: ReceiptInput) {
      await checkSupplier(actor, input.supplierId, null)
      const id = await inTransaction(async (unit) => {
        await validateLines(actor, unit, input)
        await checkCfdi(actor, unit, input.cfdiUuid)
        const w = actor.workshopId
        const { lines, ...header } = input
        const row = await unit.repo.insertReceipt(w, {
          ...header,
          number: await unit.repo.nextNumber(w, 'receipt'),
          locationId: await unit.repo.defaultLocationId(w),
          createdById: actor.id,
        })
        await unit.repo.replaceReceiptLines(w, row.id, lines)
        await rememberSupplierCodes(actor, unit, input)
        return row.id
      })
      return toReceipt(actor, id)
    },

    async updateReceipt(actor: SessionUser, id: string, input: ReceiptInput) {
      await inTransaction(async (unit) => {
        const before = await lockReceipt(actor, unit, id, 'draft')
        await checkSupplier(actor, input.supplierId, before.supplierId)
        await validateLines(actor, unit, input)
        await checkCfdi(actor, unit, input.cfdiUuid, id)
        const { lines, ...header } = input
        await unit.repo.updateReceiptHeader(actor.workshopId, id, header)
        await unit.repo.replaceReceiptLines(actor.workshopId, id, lines)
        await rememberSupplierCodes(actor, unit, input)
      })
      return toReceipt(actor, id)
    },

    /** Un borrador se puede borrar: nunca tocó el inventario. */
    async deleteReceipt(actor: SessionUser, id: string) {
      await inTransaction(async (unit) => {
        await lockReceipt(actor, unit, id, 'draft')
        await unit.repo.deleteReceipt(actor.workshopId, id)
      })
    },

    /**
     * Aplica la entrada: suma existencias y actualiza el último costo de cada
     * refacción (si aparece varias veces, cuenta el último renglón).
     */
    async applyReceipt(actor: SessionUser, id: string) {
      await inTransaction(async (unit) => {
        const receipt = await lockReceipt(actor, unit, id, 'draft')
        const lines = await unit.repo.listReceiptLines(actor.workshopId, id)
        if (lines.length === 0) throw new BusinessError(409, 'La entrada no tiene renglones')
        for (const { line, part } of lines) {
          if (!part.active) throw new BusinessError(409, `${part.name} está inactiva: quítala de la entrada`)
          await unit.repo.recordMovement(actor.workshopId, {
            partId: line.partId,
            locationId: receipt.locationId,
            type: 'receipt',
            quantity: line.quantity,
            unitCost: line.unitCost,
            receiptId: id,
            createdById: actor.id,
          })
        }
        const lastCostByPart = new Map(lines.map(({ line }) => [line.partId, line.unitCost]))
        for (const [partId, cost] of lastCostByPart) await changeCost(actor, unit, partId, cost, id)
        await unit.repo.setReceiptStatus(actor.workshopId, id, { status: 'applied', appliedById: actor.id, appliedAt: new Date() })
        await unit.partRequests.receiptApplied(actor, {
          id,
          supplierId: receipt.supplierId,
          lines: lines.map(({ line }) => ({ partId: line.partId, quantity: line.quantity, unitCost: line.unitCost })),
        })
        // Ya aplicada: cuenta para el último costo con este proveedor.
        for (const partId of lastCostByPart.keys()) await unit.repo.refreshPartSupplier(actor.workshopId, partId, receipt.supplierId)
        await unit.audit.record(actor, { entityType: RECEIPT_AUDIT_ENTITY, entityId: id, action: 'applied', data: {} })
      })
      return toReceipt(actor, id)
    },

    /**
     * Cancela una entrada aplicada (solo Administrador): movimientos inversos
     * con el mismo costo. Las refacciones cuyo último costo sigue siendo el de
     * esta entrada regresan al costo que tenían antes de aplicarla.
     */
    async cancelReceipt(actor: SessionUser, id: string, reason: string) {
      await inTransaction(async (unit) => {
        const found = await unit.repo.getReceipt(actor.workshopId, id)
        if (!found) throw notFound('Entrada')
        // Primero la deuda con el proveedor y luego la entrada: nadie le abona mientras se cancela.
        const settled = await unit.debt.lockSettled(actor, found.receipt.supplierId, 'receipt', id)
        const receipt = await lockReceipt(actor, unit, id, 'applied')
        if (settled) {
          throw new BusinessError(409, 'La entrada ya tiene pagos o notas de crédito: cancélalos primero')
        }
        const returned = await unit.repo.returnedToSupplier(actor.workshopId, { receiptIds: [id] })
        if (returned.some((r) => Number(r.returned) > 0)) {
          throw new BusinessError(409, 'Se devolvieron piezas de esta entrada al proveedor: cancela primero la nota de crédito')
        }
        const lines = await unit.repo.listReceiptLines(actor.workshopId, id)
        for (const { line } of lines) {
          await unit.repo.recordMovement(actor.workshopId, {
            partId: line.partId,
            locationId: receipt.locationId,
            type: 'receipt_cancel',
            quantity: `-${line.quantity}`,
            unitCost: line.unitCost,
            receiptId: id,
            createdById: actor.id,
          })
        }
        await unit.repo.setReceiptStatus(actor.workshopId, id, {
          status: 'cancelled',
          cancelledById: actor.id,
          cancelledAt: new Date(),
          cancelReason: reason,
        })
        await unit.partRequests.receiptCancelled(actor, id)
        // Si el último costo de la refacción sigue siendo el que puso esta entrada,
        // regresa al que tenía antes (según la bitácora).
        for (const partId of new Set(lines.map(({ line }) => line.partId))) {
          const events = await unit.audit.list(actor, PART_AUDIT_ENTITY, partId)
          const set = events.findLast(
            (e) => e.action === 'cost_changed' && (e.data as { receiptId?: string }).receiptId === id,
          )?.data as { from: string; to: string } | undefined
          const current = (await unit.repo.getPart(actor.workshopId, partId, { lock: true }))!
          if (set && current.lastCost === set.to) await changeCost(actor, unit, partId, set.from, id)
        }
        for (const partId of new Set(lines.map(({ line }) => line.partId))) {
          await unit.repo.refreshPartSupplier(actor.workshopId, partId, receipt.supplierId)
        }
        await unit.audit.record(actor, { entityType: RECEIPT_AUDIT_ENTITY, entityId: id, action: 'cancelled', data: { reason } })
      })
      return toReceipt(actor, id)
    },

    /**
     * Reconoce lo que trae el XML de una factura: el proveedor por su RFC, si
     * ya se capturó, y cada concepto por la clave de ese proveedor (aprendida
     * de compras anteriores) o por número de parte / código, si es único.
     */
    async cfdiMatch(actor: SessionUser, input: CfdiMatchInput): Promise<CfdiMatch> {
      const w = actor.workshopId
      const supplier = await suppliers.byRfc(actor, input.issuerRfc)
      const duplicate = input.uuid ? await repo.receiptByCfdiUuid(w, input.uuid) : null
      const codes = [...new Set(input.codes.filter((c): c is string => !!c))]
      const bySupplierCode = new Map(
        supplier ? (await repo.partsBySupplierCode(w, supplier.id, codes)).map((r) => [r.supplierCode.toUpperCase(), r.partId]) : [],
      )
      const matched = await Promise.all(
        input.codes.map(async (code) => {
          if (!code) return { partId: null, matchedBy: null }
          const own = bySupplierCode.get(code.toUpperCase())
          if (own) return { partId: own, matchedBy: 'supplier_code' as const }
          const found = await repo.findByCodeOrNumber(w, code)
          return found.length === 1 ? { partId: found[0]!.id, matchedBy: 'part_number' as const } : { partId: null, matchedBy: null }
        }),
      )
      const listId = (await defaultPriceList(w)).id
      const summaries = new Map(
        (await repo.getPartSummaries(w, [...new Set(matched.flatMap((m) => (m.partId ? [m.partId] : [])))], listId)).map((r) => [
          r.part.id,
          toSummary(r, can(actor.role, 'prices.see')),
        ]),
      )
      return {
        supplier,
        duplicate,
        lines: matched.map((m) => {
          const part = m.partId ? (summaries.get(m.partId) ?? null) : null
          return { part, matchedBy: part ? m.matchedBy : null }
        }),
      }
    },
  }
}

/** Facturas por pagar de este módulo (para `suppliers`): entradas a crédito aplicadas. */
export const createCreditReceipts =
  (repo: InventoryRepo): CreditSource =>
  async (actor, opts) =>
    (await repo.creditReceipts(actor.workshopId, opts)).map(({ receipt: r, total }) => ({
      kind: 'receipt',
      documentId: r.id,
      documentNumber: r.number,
      supplierId: r.supplierId,
      supplierInvoice: r.supplierInvoice,
      date: r.receivedOn,
      dueOn: r.dueOn!,
      total: purchaseTotal(total, r.invoiceTotal),
    }))

import type { PartRow } from '@erp/db'
import {
  type AdjustmentInput,
  type CreatePartInput,
  diffFields,
  formatPartCode,
  MOVEMENTS_PER_PAGE,
  PART_UNIT_SAT_KEYS,
  type PartInput,
  partNumberKey,
  PARTS_PER_PAGE,
  type PartSupplier,
  type PartSupplierInput,
  priceFromCost,
  type SearchPartsInput,
  type StockMovement,
  can,
} from '@erp/shared'
import { notFound } from '../../lib/errors.ts'
import { fieldError, normalizeReferences, PART_AUDIT_ENTITY, toSummary, translateDuplicate } from './helpers.ts'
import type { InventoryUnit } from './service.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { InventoryContext } from './context.ts'

/** Refacciones: alta, edición, búsqueda, ajustes, movimientos y quién las vende. */
export function createParts(ctx: InventoryContext) {
  const { repo, suppliers, orders, inTransaction, defaultPriceList, getPartRow, getPart, forVehicle, namesOf, supplierNamesOf } = ctx

  const PART_FIELDS = [
    'code',
    'name',
    'brandId',
    'partNumber',
    'barcode',
    'origin',
    'categoryId',
    'unit',
    'shelfLocation',
    'minStock',
    'satProductKey',
    'satUnitKey',
    'lastCost',
    'active',
    'notes',
  ] as const

  /**
   * Valida marca, categoría y listas, y arma los datos a guardar. Toda
   * refacción lleva precio en todas las listas: las que no vienen toman el
   * margen por defecto de la lista.
   */
  async function preparePart(actor: SessionUser, unit: InventoryUnit, input: PartInput, current: PartRow | null) {
    const w = actor.workshopId
    if (input.brandId && !(await unit.repo.getBrand(w, input.brandId))) throw fieldError('brandId', 'Marca no encontrada')
    const category = input.categoryId ? await unit.repo.getCategory(w, input.categoryId) : null
    if (input.categoryId && !category) throw fieldError('categoryId', 'Categoría no encontrada')

    const lists = await unit.repo.listPriceLists(w)
    const given = new Map(input.prices.map((p) => [p.priceListId, p]))
    for (const id of given.keys()) {
      if (!lists.some((l) => l.id === id)) throw fieldError('prices', 'Lista de precios no encontrada')
    }
    const existing = current ? new Map((await unit.repo.listPrices(w, current.id)).map((p) => [p.price.priceListId, p.price])) : new Map()
    const prices = lists.map((l) => {
      const p = given.get(l.id) ?? existing.get(l.id) ?? { marginPercent: l.defaultMarginPercent, price: null }
      const margin = p.marginPercent
      return {
        priceListId: l.id,
        marginPercent: margin,
        price: margin !== null ? priceFromCost(input.lastCost, margin) : p.price!,
      }
    })

    let code = input.code ?? current?.code ?? null
    while (!code) {
      const candidate = formatPartCode(await unit.repo.nextNumber(w, 'part'))
      if (!(await unit.repo.partCodeExists(w, candidate))) code = candidate
    }

    const { references, prices: _prices, ...fields } = input
    return {
      data: {
        ...fields,
        code,
        partNumberKey: input.partNumber ? partNumberKey(input.partNumber) || null : null,
        satUnitKey: input.satUnitKey ?? PART_UNIT_SAT_KEYS[input.unit],
        satProductKey: input.satProductKey ?? category?.satProductKey ?? null,
      },
      references: normalizeReferences(references),
      prices,
    }
  }

  /** Quién vende la refacción: el preferido primero, luego el que vendió más reciente. */
  async function listPartSuppliers(actor: SessionUser, partId: string): Promise<PartSupplier[]> {
    await getPartRow(actor, partId)
    const rows = await repo.listPartSuppliers(actor.workshopId, partId)
    const names = await supplierNamesOf(actor, rows.map((r) => r.supplierId))
    const show = can(actor.role, 'prices.see')
    return rows
      .map((r) => ({
        supplier: { id: r.supplierId, name: names.get(r.supplierId) ?? '' },
        supplierCode: r.supplierCode,
        lastCost: show ? r.lastCost : null,
        lastReceivedOn: r.lastReceivedOn,
        preferred: r.preferred,
      }))
      .sort(
        (a, b) =>
          Number(b.preferred) - Number(a.preferred) ||
          (b.lastReceivedOn ?? '').localeCompare(a.lastReceivedOn ?? '') ||
          a.supplier.name.localeCompare(b.supplier.name, 'es'),
      )
  }

  return {
    async searchParts(actor: SessionUser, input: SearchPartsInput) {
      const { q, page = 1, categoryId, brandId, belowMin, active = true } = input
      const priceListId = input.priceListId ?? (await defaultPriceList(actor.workshopId)).id
      const perPage = PARTS_PER_PAGE
      const fitIds = input.vehicleId ? (await forVehicle(actor, { vehicleId: input.vehicleId, priceListId })).map((p) => p.id) : undefined
      const fitSet = new Set(fitIds)
      const { items, total } = await repo.searchParts(actor.workshopId, {
        q: q || undefined,
        categoryId,
        brandId,
        belowMin,
        active,
        priceListId,
        fitIds,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      const show = can(actor.role, 'prices.see')
      return {
        items: items.map((r) => ({ ...toSummary(r, show), ...(fitIds ? { fits: fitSet.has(r.part.id) } : {}) })),
        total,
        page,
        perPage,
      }
    },

    getPart,

    /**
     * Resumen de varias refacciones con el precio de la lista indicada (o la del
     * taller). Lo usa el módulo de órdenes para validar partidas. Ignora las que no existen.
     */
    async getPartSummaries(actor: SessionUser, ids: string[], priceListId?: string | null) {
      const listId = priceListId ?? (await defaultPriceList(actor.workshopId)).id
      const rows = await repo.getPartSummaries(actor.workshopId, [...new Set(ids)], listId)
      return rows.map((r) => toSummary(r, can(actor.role, 'prices.see')))
    },

    /** Refacciones que comparten algún número con esta, la marca preferida primero. */
    async equivalents(actor: SessionUser, id: string, priceListId?: string) {
      await getPartRow(actor, id)
      const listId = priceListId ?? (await defaultPriceList(actor.workshopId)).id
      const rows = await repo.equivalents(actor.workshopId, id, listId)
      return rows.map((r) => toSummary(r, can(actor.role, 'prices.see')))
    },

    async createPart(actor: SessionUser, { initialStock, ...input }: CreatePartInput) {
      const id = await inTransaction(async (unit) => {
        const w = actor.workshopId
        const { data, references, prices } = await preparePart(actor, unit, input, null)
        const row = await unit.repo.insertPart(w, data).catch(translateDuplicate)
        await unit.repo.replaceReferences(w, row.id, references)
        await unit.repo.upsertPrices(w, row.id, prices)
        await unit.repo.refreshSearchText(w, { partId: row.id })
        if (initialStock) {
          await unit.repo.recordMovement(w, {
            partId: row.id,
            locationId: await unit.repo.defaultLocationId(w),
            type: 'initial',
            quantity: initialStock,
            unitCost: row.lastCost,
            createdById: actor.id,
          })
        }
        await unit.audit.record(actor, { entityType: PART_AUDIT_ENTITY, entityId: row.id, action: 'created', data: {} })
        return row.id
      })
      return getPart(actor, id)
    },

    /** Edita la refacción. Cambiar el último costo recalcula los precios con margen. */
    async updatePart(actor: SessionUser, id: string, input: PartInput) {
      await inTransaction(async (unit) => {
        const w = actor.workshopId
        const before = await unit.repo.getPart(w, id, { lock: true })
        if (!before) throw notFound('Refacción')
        const [refsBefore, pricesBefore] = await Promise.all([unit.repo.listReferences(w, id), unit.repo.listPrices(w, id)])
        const { data, references, prices } = await preparePart(actor, unit, input, before)
        const after = (await unit.repo.updatePart(w, id, data).catch(translateDuplicate))!
        await unit.repo.replaceReferences(w, id, references)
        await unit.repo.upsertPrices(w, id, prices)
        await unit.repo.refreshSearchText(w, { partId: id })

        const changes: Record<string, { from: unknown; to: unknown }> = diffFields(before, after, PART_FIELDS)
        const refText = (rs: { kind: string; brandName: string | null; number: string }[]) =>
          rs.map((r) => `${r.kind}:${r.brandName ?? ''}:${r.number}`).sort()
        if (JSON.stringify(refText(refsBefore)) !== JSON.stringify(refText(references))) {
          changes.references = { from: refText(refsBefore), to: refText(references) }
        }
        const priceText = (ps: { priceListId: string; marginPercent: string | null; price: string }[]) =>
          ps.map((p) => `${p.priceListId}:${p.marginPercent ?? ''}:${p.price}`).sort()
        const [pb, pa] = [priceText(pricesBefore.map((p) => p.price)), priceText(prices)]
        if (JSON.stringify(pb) !== JSON.stringify(pa)) changes.prices = { from: pb, to: pa }
        if (Object.keys(changes).length > 0) {
          await unit.audit.record(actor, { entityType: PART_AUDIT_ENTITY, entityId: id, action: 'updated', data: { changes } })
        }
      })
      return getPart(actor, id)
    },

    /** Ajuste de existencia (solo Administrador). Puede dejarla negativa. */
    async adjust(actor: SessionUser, id: string, { direction, quantity, reason, note }: AdjustmentInput) {
      await inTransaction(async (unit) => {
        const part = await getPartRow(actor, id, unit)
        await unit.repo.recordMovement(actor.workshopId, {
          partId: id,
          locationId: await unit.repo.defaultLocationId(actor.workshopId),
          type: 'adjustment',
          quantity: direction === 'out' ? `-${quantity}` : quantity,
          unitCost: part.lastCost,
          reason,
          note,
          createdById: actor.id,
        })
      })
      return getPart(actor, id)
    },

    async movements(actor: SessionUser, id: string, page = 1) {
      await getPartRow(actor, id)
      const perPage = MOVEMENTS_PER_PAGE
      const { items, total } = await repo.listMovements(actor.workshopId, id, { limit: perPage, offset: (page - 1) * perPage })
      const orderIds = [...new Set(items.flatMap((i) => (i.movement.orderId ? [i.movement.orderId] : [])))]
      const [names, numbers] = await Promise.all([
        namesOf(actor, items.map((i) => i.movement.createdById)),
        orderIds.length ? orders.numbers(actor, orderIds) : Promise.resolve([]),
      ])
      const orderNumber = new Map(numbers.map((o) => [o.id, o.number]))
      const result: StockMovement[] = items.map(({ movement: m, balance, receiptNumber }) => ({
        id: m.id,
        type: m.type,
        quantity: m.quantity,
        balance,
        unitCost: m.unitCost,
        receipt: m.receiptId && receiptNumber !== null ? { id: m.receiptId, number: receiptNumber } : null,
        order: m.orderId && orderNumber.has(m.orderId) ? { id: m.orderId, number: orderNumber.get(m.orderId)! } : null,
        reason: m.reason,
        note: m.note,
        createdBy: { id: m.createdById, name: names.get(m.createdById) ?? 'Usuario eliminado' },
        createdAt: m.createdAt,
      }))
      return { items: result, total, page, perPage }
    },

    // ── Proveedores de cada refacción ───────────────────────────────────────

    listPartSuppliers,

    /** Liga un proveedor a la refacción (o cambia su clave o si es el preferido). */
    async setPartSupplier(actor: SessionUser, partId: string, input: PartSupplierInput) {
      await getPartRow(actor, partId)
      const found = await suppliers.get(actor, input.supplierId)
      if (!found) throw fieldError('supplierId', 'Proveedor no encontrado')
      await inTransaction((unit) => unit.repo.upsertPartSupplier(actor.workshopId, partId, input))
      return listPartSuppliers(actor, partId)
    },

    async removePartSupplier(actor: SessionUser, partId: string, supplierId: string) {
      if (!(await repo.deletePartSupplier(actor.workshopId, partId, supplierId))) throw notFound('Proveedor de la refacción')
      return listPartSuppliers(actor, partId)
    },

    /** Refacciones cuyo saldo no cuadra con la suma del libro (pruebas y mantenimiento). */
    async unbalancedParts(actor: Pick<SessionUser, 'workshopId'>) {
      const ledger = await repo.ledgerTotals(actor.workshopId)
      const stocks = await Promise.all(ledger.map((l) => repo.getStock(actor.workshopId, l.partId)))
      return ledger.filter((l, i) => stocks[i] !== l.total).map((l) => l.partId)
    },
  }
}

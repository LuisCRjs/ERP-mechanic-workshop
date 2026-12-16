import type { PartRow, PriceListRow, StockReceiptRow } from '@erp/db'
import {
  type AdjustmentInput,
  applicationLabel,
  type PartApplication,
  type PartApplicationsInput,
  type PartApplicationInput,
  type PartsForVehicleQuery,
  type PartUsage,
  type LinkEquivalentsInput,
  type ImportApplicationsInput,
  type ImportEquivalencesInput,
  type ImportResult,
  type VehiclePart,
  type Brand,
  type BrandInput,
  canManageInventory,
  canSeePrices,
  type Category,
  type CategoryInput,
  costAmount,
  type CreatePartInput,
  diffFields,
  formatPartCode,
  formatReceiptNumber,
  MOVEMENTS_PER_PAGE,
  PART_UNIT_SAT_KEYS,
  type Part,
  type PartInput,
  partNumberKey,
  PARTS_PER_PAGE,
  type PartSummary,
  parseReceiptNumber,
  priceFromCost,
  type PriceList,
  type PriceListInput,
  type Receipt,
  type ReceiptInput,
  type ReceiptSummary,
  RECEIPTS_PER_PAGE,
  type SearchPartsInput,
  type SearchReceiptsInput,
  type StockMovement,
  type PartSupplier,
  type PartSupplierInput,
  type CfdiMatch,
  type CfdiMatchInput,
  purchaseTotal,
} from '@erp/shared'
import { BusinessError, notFound, uniqueViolation } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { UsersService } from '../users/service.ts'
import type { InventoryRepo, PartSummaryRow } from './repo.ts'

/** Tipos de entidad con que el inventario se registra en la bitácora. */
export const PART_AUDIT_ENTITY = 'part'
export const RECEIPT_AUDIT_ENTITY = 'stock_receipt'

/** Servicios ligados a una misma conexión: el cambio y su bitácora se guardan juntos. */
export type InventoryUnit = { repo: InventoryRepo; audit: AuditService }

/** Catálogo de vehículos (módulo `vehicles`), para las aplicaciones. */
export type VehicleCatalog = {
  vehicle: (actor: SessionUser, id: string) => Promise<{ modelId: string; year: number | null }>
  models: (actor: SessionUser, ids: string[]) => Promise<{ id: string; makeName: string; name: string }[]>
  /** Liga marca y modelo escritos al catálogo (o los da de alta). */
  resolveModel: (actor: SessionUser, make: string, model: string) => Promise<{ id: string }>
}

/** Lo que el inventario consulta de las órdenes (módulo `orders`). */
export type OrderLookup = {
  /** Folios de las órdenes, para mostrar las salidas en los movimientos. */
  numbers: (actor: SessionUser, ids: string[]) => Promise<{ id: string; number: number }[]>
  /** Refacciones que salieron en órdenes terminadas de vehículos del modelo. */
  usageForModel: (actor: SessionUser, modelId: string) => Promise<({ partId: string } & PartUsage)[]>
}

/** Lo que el inventario consulta de los proveedores (módulo `suppliers`). */
export type SupplierLookup = {
  get: (actor: SessionUser, id: string) => Promise<{ id: string; name: string; active: boolean } | null>
  names: (actor: SessionUser, ids: string[]) => Promise<{ id: string; name: string }[]>
  searchIds: (actor: SessionUser, q: string) => Promise<string[]>
  byRfc: (actor: SessionUser, rfc: string) => Promise<{ id: string; name: string; active: boolean; creditDays: number } | null>
  /** Lo abonado a la entrada en pagos vigentes ("0.00" si nada). */
  paidFor: (actor: SessionUser, receiptId: string) => Promise<string>
}

/** Factura por pagar: entrada a crédito aplicada, con lo que se debe pagar por ella. */
export type CreditReceipt = {
  receiptId: string
  receiptNumber: number
  supplierId: string
  supplierInvoice: string | null
  receivedOn: string
  dueOn: string
  total: string
}

type Deps = InventoryUnit & {
  users: Pick<UsersService, 'getNames'>
  vehicles: VehicleCatalog
  orders: OrderLookup
  suppliers: SupplierLookup
  inTransaction: <T>(fn: (unit: InventoryUnit) => Promise<T>) => Promise<T>
}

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

const fieldError = (field: string, message: string, status: 400 | 409 = 400) =>
  new BusinessError(status, message, { [field]: [message] })

/** Traduce los índices únicos a errores por campo. */
function translateDuplicate(err: unknown): never {
  const constraint = uniqueViolation(err)
  const messages: Record<string, [string, string]> = {
    parts_workshop_id_code_unique: ['code', 'Ya existe una refacción con ese código'],
    parts_workshop_id_brand_part_number_unique: ['partNumber', 'Ya existe una refacción de esa marca con ese número de parte'],
    parts_workshop_id_barcode_unique: ['barcode', 'Ya existe una refacción con ese código de barras'],
    brands_workshop_id_name_unique: ['name', 'Ya existe esa marca'],
    part_categories_workshop_id_name_unique: ['name', 'Ya existe esa categoría'],
    price_lists_workshop_id_name_unique: ['name', 'Ya existe una lista con ese nombre'],
  }
  const hit = constraint ? messages[constraint] : undefined
  if (hit) throw fieldError(hit[0], hit[1], 409)
  throw err
}

const toBrand = (b: { id: string; name: string; priority: number }): Brand => ({ id: b.id, name: b.name, priority: b.priority })
const toCategory = (c: { id: string; name: string; satProductKey: string | null }): Category => ({
  id: c.id,
  name: c.name,
  satProductKey: c.satProductKey,
})
const toPriceList = (l: PriceListRow): PriceList => ({
  id: l.id,
  name: l.name,
  defaultMarginPercent: l.defaultMarginPercent,
  isDefault: l.isDefault,
  position: l.position,
  active: l.active,
})

function toSummary(row: PartSummaryRow, showPrices: boolean): PartSummary {
  const p = row.part
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    brand: p.brandId ? { id: p.brandId, name: row.brandName ?? '' } : null,
    partNumber: p.partNumber,
    origin: p.origin,
    unit: p.unit,
    shelfLocation: p.shelfLocation,
    active: p.active,
    stock: row.stock,
    minStock: p.minStock,
    lastCost: showPrices ? p.lastCost : null,
    price: showPrices ? row.price : null,
    category: p.categoryId ? { id: p.categoryId, name: row.categoryName ?? '' } : null,
  }
}

/** Referencias normalizadas y sin repetir (la misma llave cuenta una vez). */
function normalizeReferences(refs: PartInput['references']) {
  const seen = new Set<string>()
  return refs
    .map((r) => ({ ...r, numberKey: partNumberKey(r.number) }))
    .filter((r) => (seen.has(r.numberKey) ? false : (seen.add(r.numberKey), true)))
}

export function createInventoryService({ repo, audit, users, vehicles, orders, suppliers, inTransaction }: Deps) {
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
    const show = canSeePrices(actor.role)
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

  async function getPart(actor: SessionUser, id: string) {
    return toPart(actor, await getPartRow(actor, id))
  }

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
    const show = canSeePrices(actor.role)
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

  async function namesOf(actor: SessionUser, ids: (string | null)[]) {
    const list = await users.getNames(actor, ids.filter((x): x is string => Boolean(x)))
    return new Map(list.map((u) => [u.id, u.name]))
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
    // ── Catálogos auxiliares ──────────────────────────────────────────────────

    async listBrands(actor: SessionUser) {
      return (await repo.listBrands(actor.workshopId)).map(toBrand)
    },

    /** Recepción y Caja dan de alta marcas; la prioridad solo la pone el Administrador. */
    async createBrand(actor: SessionUser, data: BrandInput) {
      const priority = canManageInventory(actor.role) ? data.priority : 0
      return toBrand(await repo.createBrand(actor.workshopId, { ...data, priority }).catch(translateDuplicate))
    },

    async updateBrand(actor: SessionUser, id: string, data: BrandInput) {
      return inTransaction(async (unit) => {
        const row = await unit.repo.updateBrand(actor.workshopId, id, data).catch(translateDuplicate)
        if (!row) throw notFound('Marca')
        await unit.repo.refreshSearchText(actor.workshopId, { brandId: id })
        return toBrand(row)
      })
    },

    async listCategories(actor: SessionUser) {
      return (await repo.listCategories(actor.workshopId)).map(toCategory)
    },

    async createCategory(actor: SessionUser, data: CategoryInput) {
      return toCategory(await repo.createCategory(actor.workshopId, data).catch(translateDuplicate))
    },

    async updateCategory(actor: SessionUser, id: string, data: CategoryInput) {
      return inTransaction(async (unit) => {
        const row = await unit.repo.updateCategory(actor.workshopId, id, data).catch(translateDuplicate)
        if (!row) throw notFound('Categoría')
        await unit.repo.refreshSearchText(actor.workshopId, { categoryId: id })
        return toCategory(row)
      })
    },

    async listPriceLists(actor: SessionUser) {
      return (await repo.listPriceLists(actor.workshopId)).map(toPriceList)
    },

    /** Lista nueva: todas las refacciones reciben precio con el margen por defecto. */
    async createPriceList(actor: SessionUser, data: PriceListInput) {
      return inTransaction(async (unit) => {
        if (data.isDefault) await unit.repo.clearDefaultPriceList(actor.workshopId, null)
        const row = await unit.repo.createPriceList(actor.workshopId, data).catch(translateDuplicate)
        await unit.repo.fillPricesForList(actor.workshopId, row.id, row.defaultMarginPercent)
        return toPriceList(row)
      })
    },

    /** Cambiar el margen por defecto no toca los precios de las refacciones existentes. */
    async updatePriceList(actor: SessionUser, id: string, data: PriceListInput) {
      return inTransaction(async (unit) => {
        const current = (await unit.repo.listPriceLists(actor.workshopId)).find((l) => l.id === id)
        if (!current) throw notFound('Lista de precios')
        if (current.isDefault && !data.isDefault) {
          throw fieldError('isDefault', 'Siempre debe haber una lista por defecto: marca otra como predeterminada')
        }
        if (data.isDefault && !data.active) throw fieldError('active', 'La lista por defecto no se puede desactivar')
        if (data.isDefault) await unit.repo.clearDefaultPriceList(actor.workshopId, id)
        const row = await unit.repo.updatePriceList(actor.workshopId, id, data).catch(translateDuplicate)
        return toPriceList(row!)
      })
    },

    // ── Refacciones ───────────────────────────────────────────────────────────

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
      const show = canSeePrices(actor.role)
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
      return rows.map((r) => toSummary(r, canSeePrices(actor.role)))
    },

    /** Refacciones que comparten algún número con esta, la marca preferida primero. */
    async equivalents(actor: SessionUser, id: string, priceListId?: string) {
      await getPartRow(actor, id)
      const listId = priceListId ?? (await defaultPriceList(actor.workshopId)).id
      const rows = await repo.equivalents(actor.workshopId, id, listId)
      return rows.map((r) => toSummary(r, canSeePrices(actor.role)))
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

    // ── Aplicaciones ────────────────────────────────────────────────────────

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

    /**
     * Liga refacciones como equivalentes: todas reciben como referencia el
     * número de parte de la primera que lo tenga (en el orden en que vienen).
     */
    async linkEquivalents(actor: SessionUser, { partIds }: LinkEquivalentsInput) {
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
    },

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
          await this.linkEquivalents(actor, { partIds: [a[0]!.id, b[0]!.id] })
          imported++
        } catch (err) {
          errors.push({ row: i + 1, message: err instanceof BusinessError ? err.message : 'Error al ligar' })
        }
      }
      return { imported, errors }
    },

    // ── Entradas ──────────────────────────────────────────────────────────────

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
        const receipt = await lockReceipt(actor, unit, id, 'applied')
        if (toHundredthsSafe(await suppliers.paidFor(actor, id)) > 0) {
          throw new BusinessError(409, 'La entrada ya tiene pagos: cancela primero los pagos al proveedor')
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
          toSummary(r, canSeePrices(actor.role)),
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

    /** Facturas por pagar: entradas a crédito aplicadas (de un proveedor o por id). */
    async creditReceipts(actor: SessionUser, opts: { supplierId?: string; ids?: string[] }): Promise<CreditReceipt[]> {
      const rows = await repo.creditReceipts(actor.workshopId, opts)
      return rows.map(({ receipt: r, total }) => ({
        receiptId: r.id,
        receiptNumber: r.number,
        supplierId: r.supplierId,
        supplierInvoice: r.supplierInvoice,
        receivedOn: r.receivedOn,
        dueOn: r.dueOn!,
        total: purchaseTotal(total, r.invoiceTotal),
      }))
    },

    // ── Proveedores de cada refacción ───────────────────────────────────────

    /** Quién vende la refacción: el preferido primero, luego el que vendió más reciente. */
    async listPartSuppliers(actor: SessionUser, partId: string): Promise<PartSupplier[]> {
      await getPartRow(actor, partId)
      const rows = await repo.listPartSuppliers(actor.workshopId, partId)
      const names = await supplierNamesOf(actor, rows.map((r) => r.supplierId))
      const show = canSeePrices(actor.role)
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
    },

    /** Liga un proveedor a la refacción (o cambia su clave o si es el preferido). */
    async setPartSupplier(actor: SessionUser, partId: string, input: PartSupplierInput) {
      await getPartRow(actor, partId)
      const found = await suppliers.get(actor, input.supplierId)
      if (!found) throw fieldError('supplierId', 'Proveedor no encontrado')
      await inTransaction((unit) => unit.repo.upsertPartSupplier(actor.workshopId, partId, input))
      return this.listPartSuppliers(actor, partId)
    },

    async removePartSupplier(actor: SessionUser, partId: string, supplierId: string) {
      if (!(await repo.deletePartSupplier(actor.workshopId, partId, supplierId))) throw notFound('Proveedor de la refacción')
      return this.listPartSuppliers(actor, partId)
    },

    /** Refacciones cuyo saldo no cuadra con la suma del libro (pruebas y mantenimiento). */
    async unbalancedParts(actor: Pick<SessionUser, 'workshopId'>) {
      const ledger = await repo.ledgerTotals(actor.workshopId)
      const stocks = await Promise.all(ledger.map((l) => repo.getStock(actor.workshopId, l.partId)))
      return ledger.filter((l, i) => stocks[i] !== l.total).map((l) => l.partId)
    },
  }
}

function toReceiptSummary(
  row: { receipt: StockReceiptRow; lineCount: number; total: string },
  supplierNames: Map<string, string>,
): ReceiptSummary {
  const r = row.receipt
  return {
    id: r.id,
    number: r.number,
    status: r.status,
    supplier: { id: r.supplierId, name: supplierNames.get(r.supplierId) ?? '' },
    supplierInvoice: r.supplierInvoice,
    receivedOn: r.receivedOn,
    paymentTerms: r.paymentTerms,
    dueOn: r.dueOn,
    lineCount: row.lineCount,
    total: row.total,
    invoiceTotal: r.invoiceTotal,
    purchaseTotal: purchaseTotal(row.total, r.invoiceTotal),
    cfdiUuid: r.cfdiUuid,
    createdAt: r.createdAt,
  }
}

/** "0.00" → 0; texto inválido cuenta como 0. */
const toHundredthsSafe = (v: string) => Math.round(Number(v) * 100) || 0

export type InventoryService = ReturnType<typeof createInventoryService>

/** Cantidad en milésimas enteras (la precisión de las existencias), para sumar sin errores de redondeo. */
export const toThousandths = (q: string) => Math.round(Number(q) * 1000)
export const fromThousandths = (n: number) => (n / 1000).toFixed(3)

/** Salida (`quantity` > 0) o devolución (< 0) de una refacción por una partida de la orden. */
export type OrderStockMove = { itemId: string; partId: string; quantity: string }

/**
 * Almacén para el módulo de órdenes, sobre la conexión que se le dé: las salidas
 * se registran en la misma transacción que el cambio de estado de la orden.
 * Qué sale y cuándo lo decide el módulo de órdenes; aquí solo se registra.
 */
export function createOrderStock(repo: InventoryRepo) {
  return {
    /** Neto que ha salido por cada partida de la orden. */
    issued: (actor: SessionUser, orderId: string) => repo.issuedForOrder(actor.workshopId, orderId),

    /** Existencia, código y unidad de las refacciones. */
    stockOf: (actor: SessionUser, partIds: string[]) => repo.stockOf(actor.workshopId, [...new Set(partIds)]),

    /**
     * Registra salidas al último costo de la refacción y devoluciones al costo
     * con que salieron. La existencia puede quedar negativa.
     */
    async move(actor: SessionUser, orderId: string, moves: OrderStockMove[]) {
      if (moves.length === 0) return
      const w = actor.workshopId
      const [locationId, issued, parts] = await Promise.all([
        repo.defaultLocationId(w),
        repo.issuedForOrder(w, orderId),
        repo.stockOf(w, [...new Set(moves.map((m) => m.partId))]),
      ])
      const outCost = new Map(issued.map((r) => [r.orderItemId, r.unitCost]))
      const lastCost = new Map(parts.map((p) => [p.id, p.lastCost]))
      for (const m of moves) {
        const n = toThousandths(m.quantity)
        if (n === 0) continue
        await repo.recordMovement(w, {
          partId: m.partId,
          locationId,
          type: n > 0 ? 'order_out' : 'order_return',
          quantity: fromThousandths(-n),
          unitCost: (n > 0 ? lastCost.get(m.partId) : (outCost.get(m.itemId) ?? lastCost.get(m.partId))) ?? '0',
          orderId,
          orderItemId: m.itemId,
          createdById: actor.id,
        })
      }
    },
  }
}

export type OrderStock = ReturnType<typeof createOrderStock>

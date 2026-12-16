import type { PriceListRow, StockReceiptRow } from '@erp/db'
import { type Brand, type Category, type PartInput, partNumberKey, type PartSummary, type PriceList, purchaseTotal, type ReceiptSummary } from '@erp/shared'
import { BusinessError, uniqueViolation } from '../../lib/errors.ts'
import type { PartSummaryRow } from './repo.ts'

/*
 * Funciones puras del inventario: errores por campo y conversión de filas a la
 * forma de la API. Sin acceso a la base.
 */

/** Tipos de entidad con que el inventario se registra en la bitácora. */
export const PART_AUDIT_ENTITY = 'part'
export const RECEIPT_AUDIT_ENTITY = 'stock_receipt'

export const fieldError = (field: string, message: string, status: 400 | 409 = 400) =>
  new BusinessError(status, message, { [field]: [message] })

/** Traduce los índices únicos a errores por campo. */
export function translateDuplicate(err: unknown): never {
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

export const toBrand = (b: { id: string; name: string; priority: number }): Brand => ({ id: b.id, name: b.name, priority: b.priority })
export const toCategory = (c: { id: string; name: string; satProductKey: string | null }): Category => ({
  id: c.id,
  name: c.name,
  satProductKey: c.satProductKey,
})
export const toPriceList = (l: PriceListRow): PriceList => ({
  id: l.id,
  name: l.name,
  defaultMarginPercent: l.defaultMarginPercent,
  isDefault: l.isDefault,
  position: l.position,
  active: l.active,
})

export function toSummary(row: PartSummaryRow, showPrices: boolean): PartSummary {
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
export function normalizeReferences(refs: PartInput['references']) {
  const seen = new Set<string>()
  return refs
    .map((r) => ({ ...r, numberKey: partNumberKey(r.number) }))
    .filter((r) => (seen.has(r.numberKey) ? false : (seen.add(r.numberKey), true)))
}

export function toReceiptSummary(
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
export const toHundredthsSafe = (v: string) => Math.round(Number(v) * 100) || 0

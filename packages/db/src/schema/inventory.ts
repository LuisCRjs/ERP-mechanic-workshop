import {
  ADJUSTMENT_REASONS,
  INVENTORY_SEQUENCE_KINDS,
  PAYMENT_TERMS,
  PART_ORIGINS,
  PART_REFERENCE_KINDS,
  PART_UNITS,
  STOCK_MOVEMENT_TYPES,
  STOCK_RECEIPT_STATUSES,
} from '@erp/shared'
import { isNotNull, sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { suppliers } from './suppliers.ts'
import { users } from './users.ts'
import { vehicleModels } from './vehicles.ts'
import { workshops } from './workshops.ts'

/*
 * Refacciones e inventario. Pertenecen al módulo `inventory`; los demás módulos
 * (órdenes, compras) las usan a través de su servicio.
 *
 * Precisión: precios de venta numeric(12,2), costos numeric(12,4) (el costo
 * por pieza sale de dividir el total de la factura), cantidades numeric(12,3).
 * Equivalencias: dos refacciones son equivalentes si comparten un número de
 * referencia (`part_references.number_key`) o uno coincide con el número de
 * parte de la otra. No hay grupos: una refacción puede reemplazar varios originales.
 */

const quantity = () => numeric({ precision: 12, scale: 3 })
const cost = () => numeric({ precision: 12, scale: 4 })
const percent = () => numeric({ precision: 7, scale: 2 })

/** Almacenes. Por ahora uno solo ("Almacén principal"), sin pantalla. */
export const locations = pgTable(
  'locations',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    isDefault: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex('locations_one_default_per_workshop').on(t.workshopId).where(sql`${t.isDefault}`)],
)

/** Marcas de refacciones. La de mayor prioridad sale primero entre equivalentes. */
export const brands = pgTable(
  'brands',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    priority: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex('brands_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`)],
)

/** Categorías finas, que funcionan como tipo de pieza ("Filtro de aceite"). */
export const partCategories = pgTable(
  'part_categories',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    /** ClaveProdServ del SAT que se copia a la refacción al crearla. */
    satProductKey: text(),
    ...timestamps,
  },
  (t) => [uniqueIndex('part_categories_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`)],
)

/** Folios consecutivos por taller: `P-000123` (refacciones) y `EN-000045` (entradas). */
export const inventorySequences = pgTable(
  'inventory_sequences',
  {
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    kind: text({ enum: INVENTORY_SEQUENCE_KINDS }).notNull(),
    lastNumber: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.workshopId, t.kind] })],
)

export const parts = pgTable(
  'parts',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    /** Código interno: `P-000123` automático o el que se capture. */
    code: text().notNull(),
    name: text().notNull(),
    brandId: uuid().references(() => brands.id),
    /** Número de parte del fabricante, como viene en la caja. */
    partNumber: text(),
    /** `partNumber` sin guiones ni espacios, en mayúsculas (ver `partNumberKey`). */
    partNumberKey: text(),
    barcode: text(),
    origin: text({ enum: PART_ORIGINS }),
    categoryId: uuid().references(() => partCategories.id),
    unit: text({ enum: PART_UNITS }).notNull().default('piece'),
    /** Ubicación física: "Anaquel 3-B". */
    shelfLocation: text(),
    minStock: quantity(),
    satProductKey: text(),
    satUnitKey: text(),
    /** Último costo de compra, sin IVA. Lo actualiza cada entrada aplicada. */
    lastCost: cost().notNull().default('0'),
    active: boolean().notNull().default(true),
    notes: text(),
    /** Código, nombre, marca, números de parte y de referencia: lo mantiene el servicio. */
    searchText: text().notNull().default(''),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('parts_workshop_id_code_unique').on(t.workshopId, t.code),
    // Sin marca cuenta como una marca más: no puede haber dos "sin marca" con el mismo número.
    uniqueIndex('parts_workshop_id_brand_part_number_unique')
      .on(t.workshopId, sql`coalesce(${t.brandId}, '00000000-0000-0000-0000-000000000000'::uuid)`, t.partNumberKey)
      .where(isNotNull(t.partNumberKey)),
    uniqueIndex('parts_workshop_id_barcode_unique').on(t.workshopId, t.barcode).where(isNotNull(t.barcode)),
    index('parts_workshop_id_part_number_key_index').on(t.workshopId, t.partNumberKey),
    index('parts_search_text_trgm_index').using('gin', t.searchText.op('gin_trgm_ops')),
  ],
)

export type PartRow = typeof parts.$inferSelect

/** Números que una refacción reemplaza: originales de la armadora o de otras marcas. */
export const partReferences = pgTable(
  'part_references',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    partId: uuid()
      .notNull()
      .references(() => parts.id, { onDelete: 'cascade' }),
    kind: text({ enum: PART_REFERENCE_KINDS }).notNull(),
    /** Armadora o marca del número ("Nissan", "Fram"); texto libre. */
    brandName: text(),
    number: text().notNull(),
    numberKey: text().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('part_references_part_id_number_key_unique').on(t.partId, t.numberKey),
    index('part_references_workshop_id_number_key_index').on(t.workshopId, t.numberKey),
  ],
)

export type PartReferenceRow = typeof partReferences.$inferSelect

/** Listas de precios (MENUDEO, MAYOREO…). Su margen solo prellena el de cada refacción nueva. */
export const priceLists = pgTable(
  'price_lists',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    defaultMarginPercent: percent().notNull().default('0'),
    isDefault: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('price_lists_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`),
    uniqueIndex('price_lists_one_default_per_workshop').on(t.workshopId).where(sql`${t.isDefault}`),
  ],
)

export type PriceListRow = typeof priceLists.$inferSelect

/**
 * Precio de cada refacción en cada lista, ya calculado. Con margen:
 * precio = último costo × (1 + margen) y se recalcula al cambiar el costo.
 * Sin margen: precio fijo escrito a mano.
 */
export const partPrices = pgTable(
  'part_prices',
  {
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    partId: uuid()
      .notNull()
      .references(() => parts.id, { onDelete: 'cascade' }),
    priceListId: uuid()
      .notNull()
      .references(() => priceLists.id),
    marginPercent: percent(),
    /** Sin IVA. */
    price: numeric({ precision: 12, scale: 2 }).notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.partId, t.priceListId] }), index().on(t.priceListId)],
)

export type PartPriceRow = typeof partPrices.$inferSelect

/**
 * Entradas de mercancía (la compra): borrador → aplicada → cancelada. A crédito,
 * la entrada aplicada es una factura por pagar (pagos en `payables.ts`).
 */
export const stockReceipts = pgTable(
  'stock_receipts',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    /** Folio consecutivo por taller (`EN-000045`). */
    number: integer().notNull(),
    status: text({ enum: STOCK_RECEIPT_STATUSES }).notNull().default('draft'),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    supplierInvoice: text(),
    receivedOn: date().notNull(),
    paymentTerms: text({ enum: PAYMENT_TERMS }).notNull().default('cash'),
    /** Solo a crédito. */
    dueOn: date(),
    /** Total de la factura con IVA; null = subtotal + IVA. */
    invoiceTotal: numeric({ precision: 12, scale: 2 }),
    /** Folio fiscal (UUID) si se capturó desde el XML del CFDI: evita capturar dos veces la misma factura. */
    cfdiUuid: text(),
    locationId: uuid()
      .notNull()
      .references(() => locations.id),
    notes: text(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    appliedById: uuid().references(() => users.id),
    appliedAt: timestamp({ withTimezone: true }),
    cancelledById: uuid().references(() => users.id),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('stock_receipts_workshop_id_number_unique').on(t.workshopId, t.number),
    index().on(t.workshopId, t.status),
    index().on(t.workshopId, t.receivedOn),
    index().on(t.workshopId, t.supplierId),
    uniqueIndex('stock_receipts_workshop_id_cfdi_uuid_unique')
      .on(t.workshopId, t.cfdiUuid)
      .where(sql`${t.cfdiUuid} is not null and ${t.status} <> 'cancelled'`),
    check('stock_receipts_due_on', sql`(${t.paymentTerms} = 'credit') = (${t.dueOn} IS NOT NULL)`),
    check(
      'stock_receipts_status_fields',
      sql`(${t.status} = 'draft' OR ${t.appliedAt} IS NOT NULL) AND (${t.status} <> 'cancelled' OR ${t.cancelledAt} IS NOT NULL)`,
    ),
  ],
)

export type StockReceiptRow = typeof stockReceipts.$inferSelect

export const stockReceiptLines = pgTable(
  'stock_receipt_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    receiptId: uuid()
      .notNull()
      .references(() => stockReceipts.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    partId: uuid()
      .notNull()
      .references(() => parts.id),
    quantity: quantity().notNull(),
    /** Costo por unidad, sin IVA. */
    unitCost: cost().notNull(),
    ...timestamps,
  },
  (t) => [
    index().on(t.receiptId, t.position),
    index().on(t.partId),
    check('stock_receipt_lines_quantity_positive', sql`${t.quantity} > 0`),
    check('stock_receipt_lines_unit_cost_not_negative', sql`${t.unitCost} >= 0`),
  ],
)

export type StockReceiptLineRow = typeof stockReceiptLines.$inferSelect

/**
 * Libro de inventario. Solo inserciones: nunca se edita ni se borra; los
 * errores se corrigen con movimientos inversos. La existencia es la suma de
 * `quantity`; `stock_balances` la guarda ya sumada.
 */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    partId: uuid()
      .notNull()
      .references(() => parts.id),
    locationId: uuid()
      .notNull()
      .references(() => locations.id),
    type: text({ enum: STOCK_MOVEMENT_TYPES }).notNull(),
    /** Positiva entra, negativa sale. */
    quantity: quantity().notNull(),
    /** Costo por unidad al momento del movimiento, sin IVA. */
    unitCost: cost().notNull(),
    receiptId: uuid().references(() => stockReceipts.id),
    /**
     * Salidas y devoluciones por orden de servicio (módulo `orders`). Sin llave
     * foránea: el inventario no depende de las tablas de órdenes, y la partida
     * se puede borrar después de reponer su pieza.
     */
    orderId: uuid(),
    orderItemId: uuid(),
    /**
     * Devoluciones al proveedor por una nota de crédito (módulo `suppliers`).
     * Sin llave foránea, igual que las órdenes. `receiptId` es la entrada de donde salen.
     */
    creditNoteId: uuid(),
    reason: text({ enum: ADJUSTMENT_REASONS }),
    note: text(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.workshopId, t.partId, t.createdAt),
    index().on(t.receiptId),
    index().on(t.workshopId, t.orderId),
    index().on(t.workshopId, t.creditNoteId),
    check('stock_movements_quantity_not_zero', sql`${t.quantity} <> 0`),
    check(
      'stock_movements_type_fields',
      sql`(${t.type} NOT IN ('receipt', 'receipt_cancel') OR ${t.receiptId} IS NOT NULL)
        AND (${t.type} <> 'adjustment' OR ${t.reason} IS NOT NULL)
        AND (${t.type} NOT IN ('order_out', 'order_return') OR (${t.orderId} IS NOT NULL AND ${t.orderItemId} IS NOT NULL))
        AND (${t.type} <> 'order_out' OR ${t.quantity} < 0)
        AND (${t.type} <> 'order_return' OR ${t.quantity} > 0)
        AND (${t.type} NOT IN ('supplier_return', 'supplier_return_cancel') OR (${t.receiptId} IS NOT NULL AND ${t.creditNoteId} IS NOT NULL))
        AND (${t.type} <> 'supplier_return' OR ${t.quantity} < 0)
        AND (${t.type} <> 'supplier_return_cancel' OR ${t.quantity} > 0)`,
    ),
  ],
)

export type StockMovementRow = typeof stockMovements.$inferSelect

/**
 * Existencia por refacción y almacén: suma de `stock_movements.quantity`.
 * Se actualiza en la misma transacción que cada movimiento y se puede
 * recalcular desde el libro. Puede quedar negativa (se permite con advertencia).
 */
export const stockBalances = pgTable(
  'stock_balances',
  {
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    partId: uuid()
      .notNull()
      .references(() => parts.id),
    locationId: uuid()
      .notNull()
      .references(() => locations.id),
    quantity: quantity().notNull().default('0'),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.partId, t.locationId] })],
)

export type StockBalanceRow = typeof stockBalances.$inferSelect

/**
 * Aplicaciones capturadas a mano: la refacción le queda a ese modelo en ese
 * rango de años (vacío = todos). Las que salen del uso se calculan de las órdenes terminadas.
 */
export const partApplications = pgTable(
  'part_applications',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    partId: uuid()
      .notNull()
      .references(() => parts.id, { onDelete: 'cascade' }),
    modelId: uuid()
      .notNull()
      .references(() => vehicleModels.id),
    yearFrom: integer(),
    yearTo: integer(),
    /** "Motor 1.6", "solo con A/C". */
    note: text(),
    ...timestamps,
  },
  (t) => [
    index().on(t.partId),
    index().on(t.workshopId, t.modelId),
    check('part_applications_years', sql`${t.yearFrom} is null or ${t.yearTo} is null or ${t.yearFrom} <= ${t.yearTo}`),
  ],
)

export type PartApplicationRow = typeof partApplications.$inferSelect

/**
 * Proveedores que venden la refacción: su clave para ella, el preferido y el
 * último costo y fecha de compra. Estos dos se recalculan de las entradas
 * aplicadas cada vez que se aplica o cancela una.
 */
export const partSuppliers = pgTable(
  'part_suppliers',
  {
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    partId: uuid()
      .notNull()
      .references(() => parts.id, { onDelete: 'cascade' }),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    /** Clave o número con que el proveedor la vende (para reconocerla en su factura). */
    supplierCode: text(),
    preferred: boolean().notNull().default(false),
    lastCost: cost(),
    lastReceivedOn: date(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.partId, t.supplierId] }),
    index().on(t.workshopId, t.supplierId),
    uniqueIndex('part_suppliers_preferred_unique').on(t.partId).where(sql`${t.preferred}`),
  ],
)

export type PartSupplierRow = typeof partSuppliers.$inferSelect

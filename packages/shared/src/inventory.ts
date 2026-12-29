import { z } from 'zod'
import { optional, optionalText, queryBool } from './fields.ts'
import { costSchema, formatQuantity, marginSchema, moneySchema, stockQuantitySchema } from './money.ts'
import { paymentTermsSchema } from './suppliers.ts'
import { vehicleYearSchema } from './vehicles.ts'

/*
 * Refacciones e inventario (slice 7a). Valores guardados en inglés; etiquetas
 * en español para la pantalla.
 */

/** Unidades de medida. Cantidades con hasta 3 decimales (4.5 L, 0.250 kg). */
export const PART_UNITS = ['piece', 'pair', 'set', 'kit', 'liter', 'meter', 'kilogram'] as const
export const partUnitSchema = z.enum(PART_UNITS)
export type PartUnit = z.infer<typeof partUnitSchema>
export const PART_UNIT_LABELS: Record<PartUnit, string> = {
  piece: 'Pieza',
  pair: 'Par',
  set: 'Juego',
  kit: 'Kit',
  liter: 'Litro',
  meter: 'Metro',
  kilogram: 'Kilo',
}
const PART_UNIT_PLURALS: Record<PartUnit, string> = {
  piece: 'piezas',
  pair: 'pares',
  set: 'juegos',
  kit: 'kits',
  liter: 'litros',
  meter: 'metros',
  kilogram: 'kilos',
}
/** La unidad como se dice con esa cantidad: "pieza" solo con 1; "piezas" con 0, 1.5 o 10. */
export const partUnitText = (quantity: string, unit: PartUnit) =>
  Math.abs(Number(quantity)) === 1 ? PART_UNIT_LABELS[unit].toLowerCase() : PART_UNIT_PLURALS[unit]
/** Cantidad con su unidad: "36 litros", "1 juego". */
export const formatPartQuantity = (quantity: string, unit: PartUnit) => `${formatQuantity(quantity)} ${partUnitText(quantity, unit)}`
/** ClaveUnidad del SAT que se propone al crear la refacción (CFDI, slice 11). */
export const PART_UNIT_SAT_KEYS: Record<PartUnit, string> = {
  piece: 'H87',
  pair: 'PR',
  set: 'SET',
  kit: 'KT',
  liter: 'LTR',
  meter: 'MTR',
  kilogram: 'KGM',
}

/** Original de agencia, equipo original (OEM) o de repuesto. */
export const PART_ORIGINS = ['original', 'oem', 'aftermarket'] as const
export const partOriginSchema = z.enum(PART_ORIGINS)
export type PartOrigin = z.infer<typeof partOriginSchema>
export const PART_ORIGIN_LABELS: Record<PartOrigin, string> = {
  original: 'Original',
  oem: 'OEM',
  aftermarket: 'Genérica',
}

/** Número que una refacción reemplaza: original de la armadora u otra marca. */
export const PART_REFERENCE_KINDS = ['oe', 'alt'] as const
export const partReferenceKindSchema = z.enum(PART_REFERENCE_KINDS)
export type PartReferenceKind = z.infer<typeof partReferenceKindSchema>
export const PART_REFERENCE_KIND_LABELS: Record<PartReferenceKind, string> = {
  oe: 'Número original',
  alt: 'Otra marca',
}

export const STOCK_RECEIPT_STATUSES = ['draft', 'applied', 'cancelled'] as const
export const stockReceiptStatusSchema = z.enum(STOCK_RECEIPT_STATUSES)
export type StockReceiptStatus = z.infer<typeof stockReceiptStatusSchema>
export const STOCK_RECEIPT_STATUS_LABELS: Record<StockReceiptStatus, string> = {
  draft: 'Borrador',
  applied: 'Aplicada',
  cancelled: 'Cancelada',
}

/**
 * Tipos de movimiento del libro de inventario. `order_out` sale al terminar la
 * orden; `order_return` regresa la pieza si la orden vuelve a en proceso o se cancela.
 */
export const STOCK_MOVEMENT_TYPES = [
  'initial',
  'receipt',
  'receipt_cancel',
  'adjustment',
  'order_out',
  'order_return',
  'supplier_return',
  'supplier_return_cancel',
] as const
export const stockMovementTypeSchema = z.enum(STOCK_MOVEMENT_TYPES)
export type StockMovementType = z.infer<typeof stockMovementTypeSchema>
export const STOCK_MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  initial: 'Inventario inicial',
  receipt: 'Entrada',
  receipt_cancel: 'Cancelación de entrada',
  adjustment: 'Ajuste',
  order_out: 'Salida por orden',
  order_return: 'Devolución de orden',
  supplier_return: 'Devolución a proveedor',
  supplier_return_cancel: 'Cancelación de devolución a proveedor',
}

export const ADJUSTMENT_REASONS = ['count_difference', 'damaged', 'lost', 'internal_use', 'capture_error', 'other'] as const
export const adjustmentReasonSchema = z.enum(ADJUSTMENT_REASONS)
export type AdjustmentReason = z.infer<typeof adjustmentReasonSchema>
export const ADJUSTMENT_REASON_LABELS: Record<AdjustmentReason, string> = {
  count_difference: 'Diferencia en conteo',
  damaged: 'Dañada',
  lost: 'Extraviada',
  internal_use: 'Uso interno del taller',
  capture_error: 'Error de captura',
  other: 'Otro',
}

/** Folios consecutivos del módulo de inventario. */
export const INVENTORY_SEQUENCE_KINDS = ['part', 'receipt'] as const
export type InventorySequenceKind = (typeof INVENTORY_SEQUENCE_KINDS)[number]

/** ClaveUnidad del SAT para servicios ("Unidad de servicio"). */
export const SERVICE_SAT_UNIT_KEY = 'E48'

/**
 * Llave de búsqueda de un número de parte o de referencia: mayúsculas, solo
 * letras y dígitos. "gp-153", "GP 153" y "GP153" dan "GP153".
 */
export function partNumberKey(value: string): string {
  return value.toUpperCase().replace(/[^0-9A-Z]/g, '')
}

/** "P-000123" */
export const formatPartCode = (n: number) => `P-${String(n).padStart(6, '0')}`
/** "EN-000045" */
export const formatReceiptNumber = (n: number) => `EN-${String(n).padStart(6, '0')}`
/** "EN-45", "en000045" o "45" → 45. */
export function parseReceiptNumber(text: string): number | null {
  const m = /^(?:EN-?)?0*(\d{1,9})$/i.exec(text.trim())
  return m ? Number(m[1]) : null
}

const requiredText = (message: string, max: number) =>
  z.string().trim().min(1, message).max(max, `Máximo ${max} caracteres`)

/** ClaveProdServ del SAT: 8 dígitos. Opcional hasta la facturación (slice 11). */
export const satProductKeySchema = optional(
  z.string().refine((v) => v === '' || /^\d{8}$/.test(v), 'La clave SAT lleva 8 dígitos'),
)
/** ClaveUnidad del SAT: 2 o 3 caracteres ("H87", "E48"). */
export const satUnitKeySchema = optional(
  z
    .string()
    .toUpperCase()
    .refine((v) => v === '' || /^[A-Z0-9]{2,3}$/.test(v), 'Clave de unidad inválida'),
)

const idName = z.object({ id: z.uuid(), name: z.string() })

// ── Marcas ───────────────────────────────────────────────────────────────────

export const brandInputSchema = z.object({
  name: requiredText('Escribe la marca', 60),
  /** Mayor prioridad = sale primero entre equivalentes. */
  priority: z.coerce.number({ error: 'Prioridad inválida' }).int('Prioridad inválida').min(0).max(100).default(0),
})
export type BrandFormValues = z.input<typeof brandInputSchema>
export type BrandInput = z.output<typeof brandInputSchema>

export const brandSchema = z.object({ id: z.uuid(), name: z.string(), priority: z.number().int() })
export type Brand = z.infer<typeof brandSchema>

// ── Categorías (de refacciones y de servicios) ──────────────────────────────

export const categoryInputSchema = z.object({
  name: requiredText('Escribe la categoría', 80),
  satProductKey: satProductKeySchema,
})
export type CategoryFormValues = z.input<typeof categoryInputSchema>
export type CategoryInput = z.output<typeof categoryInputSchema>

export const categorySchema = z.object({ id: z.uuid(), name: z.string(), satProductKey: z.string().nullable() })
export type Category = z.infer<typeof categorySchema>

// ── Listas de precios ───────────────────────────────────────────────────────

export const priceListInputSchema = z.object({
  name: requiredText('Escribe el nombre de la lista', 40),
  /** Solo prellena el margen de las refacciones nuevas. */
  defaultMarginPercent: marginSchema(),
  isDefault: z.boolean().default(false),
  position: z.coerce.number().int().min(0).max(1000).default(0),
  active: z.boolean().default(true),
})
export type PriceListFormValues = z.input<typeof priceListInputSchema>
export type PriceListInput = z.output<typeof priceListInputSchema>

export const priceListSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  defaultMarginPercent: z.string(),
  isDefault: z.boolean(),
  position: z.number().int(),
  active: z.boolean(),
})
export type PriceList = z.infer<typeof priceListSchema>

// ── Refacciones ─────────────────────────────────────────────────────────────

export const partReferenceInputSchema = z.object({
  kind: partReferenceKindSchema,
  brandName: optionalText(60),
  number: requiredText('Escribe el número', 60).refine((v) => partNumberKey(v) !== '', 'Número inválido'),
})
export type PartReferenceInput = z.output<typeof partReferenceInputSchema>

/** Precio en una lista: con margen se calcula del último costo; sin margen es fijo. */
export const partPriceInputSchema = z
  .object({
    priceListId: z.uuid('Lista inválida'),
    marginPercent: z.union([marginSchema(), z.null()]),
    price: z.union([moneySchema('Escribe el precio'), z.null()]),
  })
  .refine((p) => p.marginPercent !== null || p.price !== null, {
    path: ['price'],
    message: 'Escribe el margen o un precio fijo',
  })
export type PartPriceInput = z.output<typeof partPriceInputSchema>

const optionalQuantity = z
  .union([z.string(), z.number(), z.null()])
  .transform((v) => (v === null || (typeof v === 'string' && v.trim() === '') ? null : v))
  .pipe(z.union([z.null(), stockQuantitySchema()]))

export const partInputSchema = z.object({
  /** Vacío = folio automático `P-000123`. */
  code: optional(
    z
      .string()
      .toUpperCase()
      .max(30, 'Máximo 30 caracteres'),
  ),
  name: requiredText('Escribe el nombre', 200),
  brandId: z.uuid('Marca inválida').nullable(),
  partNumber: optionalText(60),
  barcode: optional(
    z
      .string()
      .max(60, 'Máximo 60 caracteres')
      .refine((v) => !/\s/.test(v), 'El código de barras no lleva espacios'),
  ),
  origin: partOriginSchema.nullable(),
  categoryId: z.uuid('Categoría inválida').nullable(),
  unit: partUnitSchema,
  shelfLocation: optionalText(60),
  minStock: optionalQuantity,
  satProductKey: satProductKeySchema,
  satUnitKey: satUnitKeySchema,
  /** Último costo sin IVA. Normalmente lo actualizan las entradas. */
  lastCost: costSchema(),
  active: z.boolean().default(true),
  notes: optionalText(1000),
  references: partReferenceInputSchema.array().max(50, 'Máximo 50 números'),
  prices: partPriceInputSchema.array().max(20),
})
export type PartFormValues = z.input<typeof partInputSchema>
export type PartInput = z.output<typeof partInputSchema>

/** Alta: además, existencia inicial opcional (al último costo). */
export const createPartSchema = partInputSchema.extend({ initialStock: optionalQuantity })
export type CreatePartFormValues = z.input<typeof createPartSchema>
export type CreatePartInput = z.output<typeof createPartSchema>

export const PARTS_PER_PAGE = 20

/** Booleano de búsqueda: "true"/"false" en la API (query string) o booleano en la URL del front. */

export const searchPartsSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  categoryId: z.uuid().optional().catch(undefined),
  brandId: z.uuid().optional().catch(undefined),
  /** Solo las que están por debajo de su mínimo. */
  belowMin: queryBool,
  /** Por omisión solo activas; `false` = solo inactivas. */
  active: queryBool,
  /** Lista cuyo precio se muestra; por omisión la del taller. */
  priceListId: z.uuid().optional().catch(undefined),
  /** Vehículo de la orden: las que le quedan salen primero, marcadas. */
  vehicleId: z.uuid().optional().catch(undefined),
})
export type SearchPartsInput = z.infer<typeof searchPartsSchema>

export const partReferenceSchema = z.object({
  id: z.uuid(),
  kind: partReferenceKindSchema,
  brandName: z.string().nullable(),
  number: z.string(),
})
export type PartReference = z.infer<typeof partReferenceSchema>

export const partPriceSchema = z.object({
  priceListId: z.uuid(),
  priceListName: z.string(),
  marginPercent: z.string().nullable(),
  price: z.string(),
})
export type PartPrice = z.infer<typeof partPriceSchema>

/** Renglón del listado y de búsquedas (equivalentes, elegir en la cotización). */
export const partSummarySchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  brand: idName.nullable(),
  partNumber: z.string().nullable(),
  origin: partOriginSchema.nullable(),
  unit: partUnitSchema,
  shelfLocation: z.string().nullable(),
  active: z.boolean(),
  stock: z.string(),
  minStock: z.string().nullable(),
  /** null para quien no ve costos ni precios. */
  lastCost: z.string().nullable(),
  /** Precio en la lista pedida (o la del taller); null si no ve precios. */
  price: z.string().nullable(),
  category: idName.nullable(),
  /** Solo al buscar para un vehículo: le queda (capturada o equivalente). */
  fits: z.boolean().optional(),
})
export type PartSummary = z.infer<typeof partSummarySchema>

export const partListSchema = z.object({
  items: partSummarySchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type PartList = z.infer<typeof partListSchema>

export const partSchema = partSummarySchema.extend({
  barcode: z.string().nullable(),
  satProductKey: z.string().nullable(),
  satUnitKey: z.string().nullable(),
  notes: z.string().nullable(),
  references: partReferenceSchema.array(),
  /** Vacío para quien no ve precios. */
  prices: partPriceSchema.array(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Part = z.infer<typeof partSchema>

/** Bajo mínimo: tiene mínimo y la existencia es menor. */
export const isBelowMin = (p: Pick<PartSummary, 'stock' | 'minStock'>) =>
  p.minStock !== null && Number(p.stock) < Number(p.minStock)

// ── Movimientos y ajustes ───────────────────────────────────────────────────

export const ADJUSTMENT_DIRECTIONS = ['in', 'out'] as const
export const adjustmentInputSchema = z.object({
  direction: z.enum(ADJUSTMENT_DIRECTIONS, { error: 'Elige si entra o sale' }),
  quantity: stockQuantitySchema(),
  reason: adjustmentReasonSchema,
  note: optionalText(300),
})
export type AdjustmentFormValues = z.input<typeof adjustmentInputSchema>
export type AdjustmentInput = z.output<typeof adjustmentInputSchema>

export const MOVEMENTS_PER_PAGE = 50

export const pageSchema = z.object({ page: z.coerce.number().int().min(1).optional().catch(undefined) })

export const stockMovementSchema = z.object({
  id: z.uuid(),
  type: stockMovementTypeSchema,
  quantity: z.string(),
  /** Existencia después del movimiento. */
  balance: z.string(),
  unitCost: z.string(),
  receipt: z.object({ id: z.uuid(), number: z.number().int() }).nullable(),
  /** Salidas y devoluciones por orden de servicio. */
  order: z.object({ id: z.uuid(), number: z.number().int() }).nullable(),
  reason: adjustmentReasonSchema.nullable(),
  note: z.string().nullable(),
  createdBy: idName,
  createdAt: z.coerce.date(),
})
export type StockMovement = z.infer<typeof stockMovementSchema>

export const stockMovementListSchema = z.object({
  items: stockMovementSchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type StockMovementList = z.infer<typeof stockMovementListSchema>

// ── Entradas ────────────────────────────────────────────────────────────────

/** Folio fiscal (UUID) del CFDI, en mayúsculas. */
export const cfdiUuidSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/, 'Folio fiscal inválido')

/** Lo que el servidor necesita del XML para reconocer proveedor y refacciones. */
export const cfdiMatchInputSchema = z.object({
  issuerRfc: z.string().trim().toUpperCase().min(12).max(13),
  uuid: cfdiUuidSchema.nullable(),
  /** `NoIdentificacion` de cada concepto, en orden (null si no trae). */
  codes: z.string().trim().max(100).nullable().array().max(300),
})
export type CfdiMatchInput = z.output<typeof cfdiMatchInputSchema>

export const cfdiMatchSchema = z.object({
  /** Proveedor con ese RFC, si ya existe. */
  supplier: z.object({ id: z.uuid(), name: z.string(), active: z.boolean(), creditDays: z.number().int() }).nullable(),
  /** Entrada vigente (no cancelada) con el mismo folio fiscal. */
  duplicate: z.object({ id: z.uuid(), number: z.number().int() }).nullable(),
  /** Por concepto, en orden: la refacción reconocida y cómo. */
  lines: z
    .object({
      part: partSummarySchema.nullable(),
      matchedBy: z.enum(['supplier_code', 'part_number']).nullable(),
    })
    .array(),
})
export type CfdiMatch = z.infer<typeof cfdiMatchSchema>

export const receiptLineInputSchema = z.object({
  partId: z.uuid('Elige la refacción'),
  quantity: stockQuantitySchema(),
  /** Por unidad, sin IVA. */
  unitCost: costSchema(),
  /**
   * Clave con que el proveedor vende la refacción (de su XML). No se guarda en
   * el renglón: se recuerda en los proveedores de la refacción para reconocerla la próxima vez.
   */
  supplierCode: optionalText(60).optional(),
})
export type ReceiptLineInput = z.output<typeof receiptLineInputSchema>

export const receiptInputSchema = z
  .object({
    supplierId: z.uuid('Elige el proveedor'),
    supplierInvoice: optionalText(60),
    receivedOn: z.iso.date('Fecha inválida'),
    /** A crédito queda como factura por pagar hasta `dueOn`. */
    paymentTerms: paymentTermsSchema,
    dueOn: z.iso.date('Fecha inválida').nullable(),
    /** Total de la factura con IVA; vacío = subtotal + IVA. Sirve para cuadrar centavos con el proveedor. */
    invoiceTotal: z
      .union([z.string(), z.number(), z.null()])
      .transform((v) => (v === null || (typeof v === 'string' && v.trim() === '') ? null : v))
      .pipe(z.union([z.null(), moneySchema()])),
    notes: optionalText(1000),
    /** Folio fiscal del CFDI si la entrada se llenó desde el XML. */
    cfdiUuid: cfdiUuidSchema.nullable().optional(),
    lines: receiptLineInputSchema.array().min(1, 'Agrega al menos una refacción').max(300, 'Máximo 300 renglones'),
  })
  .superRefine((v, ctx) => {
    if (v.paymentTerms === 'credit' && !v.dueOn) {
      ctx.addIssue({ code: 'custom', path: ['dueOn'], message: 'Escribe la fecha de vencimiento' })
    }
    if (v.dueOn && v.dueOn < v.receivedOn) {
      ctx.addIssue({ code: 'custom', path: ['dueOn'], message: 'Vence antes de recibirse' })
    }
  })
  .transform((v) => (v.paymentTerms === 'cash' ? { ...v, dueOn: null } : v))
export type ReceiptFormValues = z.input<typeof receiptInputSchema>
export type ReceiptInput = z.output<typeof receiptInputSchema>

export const cancelReceiptSchema = z.object({
  reason: requiredText('Escribe el motivo de la cancelación', 300),
})
export type CancelReceiptInput = z.output<typeof cancelReceiptSchema>

export const RECEIPTS_PER_PAGE = 20

export const searchReceiptsSchema = z.object({
  /** Folio, proveedor o factura. */
  q: z.string().trim().max(100).optional().catch(undefined),
  status: stockReceiptStatusSchema.optional().catch(undefined),
  supplierId: z.uuid().optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
})
export type SearchReceiptsInput = z.infer<typeof searchReceiptsSchema>

export const receiptLineSchema = z.object({
  id: z.uuid(),
  part: z.object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    brandName: z.string().nullable(),
    partNumber: z.string().nullable(),
    unit: partUnitSchema,
  }),
  quantity: z.string(),
  unitCost: z.string(),
  /** Cantidad × costo. */
  amount: z.string(),
})
export type ReceiptLine = z.infer<typeof receiptLineSchema>

export const receiptSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  status: stockReceiptStatusSchema,
  supplier: z.object({ id: z.uuid(), name: z.string() }),
  supplierInvoice: z.string().nullable(),
  receivedOn: z.string(),
  paymentTerms: paymentTermsSchema,
  dueOn: z.string().nullable(),
  lineCount: z.number().int(),
  /** Suma de importes, sin IVA. */
  total: z.string(),
  /** Total de la factura capturado (con IVA), si se capturó. */
  invoiceTotal: z.string().nullable(),
  /** Lo que se paga: el total de la factura o subtotal + IVA. */
  purchaseTotal: z.string(),
  cfdiUuid: z.string().nullable(),
  createdAt: z.coerce.date(),
})
export type ReceiptSummary = z.infer<typeof receiptSummarySchema>

export const receiptListSchema = z.object({
  items: receiptSummarySchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type ReceiptList = z.infer<typeof receiptListSchema>

export const receiptSchema = receiptSummarySchema.extend({
  notes: z.string().nullable(),
  lines: receiptLineSchema.array(),
  createdBy: idName,
  appliedBy: idName.nullable(),
  appliedAt: z.coerce.date().nullable(),
  cancelledBy: idName.nullable(),
  cancelledAt: z.coerce.date().nullable(),
  cancelReason: z.string().nullable(),
  updatedAt: z.coerce.date(),
})
export type Receipt = z.infer<typeof receiptSchema>

// ── Aplicaciones (con qué vehículos es compatible) ──────────────────────────

export const partApplicationInputSchema = z
  .object({
    modelId: z.uuid('Elige el modelo'),
    yearFrom: vehicleYearSchema,
    yearTo: vehicleYearSchema,
    note: optionalText(100),
  })
  .refine((a) => a.yearFrom === null || a.yearTo === null || a.yearFrom <= a.yearTo, {
    path: ['yearTo'],
    message: 'El año final debe ser igual o posterior al inicial',
  })
export type PartApplicationInput = z.output<typeof partApplicationInputSchema>

export const partApplicationsInputSchema = z.object({
  applications: partApplicationInputSchema.array().max(200, 'Máximo 200 aplicaciones'),
})
export type PartApplicationsFormValues = z.input<typeof partApplicationsInputSchema>
export type PartApplicationsInput = z.output<typeof partApplicationsInputSchema>

export const partApplicationSchema = z.object({
  id: z.uuid(),
  modelId: z.uuid(),
  makeName: z.string(),
  modelName: z.string(),
  yearFrom: z.number().int().nullable(),
  yearTo: z.number().int().nullable(),
  note: z.string().nullable(),
})
export type PartApplication = z.infer<typeof partApplicationSchema>

/** "Nissan Tsuru 1992–2017", "Nissan Tsuru 2010 en adelante", "Nissan Tsuru (todos)". */
export function applicationLabel(a: Pick<PartApplication, 'makeName' | 'modelName' | 'yearFrom' | 'yearTo'>) {
  const years =
    a.yearFrom && a.yearTo
      ? a.yearFrom === a.yearTo
        ? String(a.yearFrom)
        : `${a.yearFrom}–${a.yearTo}`
      : a.yearFrom
        ? `${a.yearFrom} en adelante`
        : a.yearTo
          ? `hasta ${a.yearTo}`
          : '(todos los años)'
  return `${a.makeName} ${a.modelName} ${years}`
}

/** Por vehículo registrado (`vehicleId`) o por modelo y año (consulta de mostrador). */
export const partsForVehicleQuerySchema = z
  .object({
    vehicleId: z.uuid().optional().catch(undefined),
    modelId: z.uuid().optional().catch(undefined),
    year: z.coerce.number().int().min(1950).max(2100).optional().catch(undefined),
    categoryId: z.uuid().optional().catch(undefined),
    priceListId: z.uuid().optional().catch(undefined),
  })
  .refine((q) => q.vehicleId || q.modelId, { message: 'Elige un vehículo o un modelo' })
export type PartsForVehicleQuery = z.infer<typeof partsForVehicleQuerySchema>

/** Veces que la refacción salió en órdenes terminadas de vehículos del mismo modelo, y de qué años. */
export const partUsageSchema = z.object({ times: z.number().int(), years: z.number().int().array() })
export type PartUsage = z.infer<typeof partUsageSchema>

/**
 * Refacción sugerida para un vehículo: capturada para su modelo (`application`),
 * usada antes en ese modelo (`used`) o equivalente de alguna de ellas.
 */
export const vehiclePartSchema = partSummarySchema.extend({
  fit: z.enum(['application', 'used', 'equivalent']),
  /** Nota de la aplicación ("motor 1.6"). */
  note: z.string().nullable(),
  /** Uso en órdenes terminadas del mismo modelo (también en las capturadas). */
  usage: partUsageSchema.nullable(),
})
export type VehiclePart = z.infer<typeof vehiclePartSchema>

/** "2010" · "2010–2012" · "2008, 2010 y 2012" */
const yearsText = (years: number[]) => {
  if (years.length <= 1) return years.join('')
  const consecutive = years.every((y, i) => i === 0 || y === years[i - 1]! + 1)
  return consecutive ? `${years[0]}–${years.at(-1)}` : `${years.slice(0, -1).join(', ')} y ${years.at(-1)}`
}

/** "usada 3 veces (2010–2012)" */
export const usageText = ({ times, years }: PartUsage) =>
  `usada ${times} ${times === 1 ? 'vez' : 'veces'}${years.length ? ` (${yearsText(years)})` : ''}`

/** Por qué se sugiere la refacción: "Motor 1.6 · usada 2 veces", "usada 1 vez (2012)", "equivalente". */
export function vehiclePartHint(p: Pick<VehiclePart, 'fit' | 'note' | 'usage'>): string {
  if (p.fit === 'equivalent') return 'equivalente'
  return [p.note, p.usage ? usageText(p.usage) : null].filter(Boolean).join(' · ')
}

/** Ligar varias refacciones como equivalentes entre sí. */
export const linkEquivalentsSchema = z.object({
  partIds: z.array(z.uuid()).min(2, 'Elige al menos dos refacciones').max(50, 'Máximo 50 a la vez'),
})
export type LinkEquivalentsInput = z.output<typeof linkEquivalentsSchema>

/** Buscar refacciones que ya tienen un número (para preguntar si son equivalentes). */
export const byNumberQuerySchema = z.object({
  number: z.string().trim().min(1).max(60),
  excludeId: z.uuid().optional().catch(undefined),
})

// ── Importación (CSV desde Excel) ───────────────────────────────────────────

/** Renglón de aplicaciones: la refacción por código o número de parte. */
export const applicationImportRowSchema = z.object({
  part: z.string().trim().min(1, 'Falta la refacción'),
  make: z.string().trim().min(1, 'Falta la marca').max(50),
  model: z.string().trim().min(1, 'Falta el modelo').max(50),
  yearFrom: vehicleYearSchema,
  yearTo: vehicleYearSchema,
  note: optionalText(100),
})
export const importApplicationsSchema = z.object({ rows: applicationImportRowSchema.array().min(1).max(5000) })
export type ImportApplicationsInput = z.output<typeof importApplicationsSchema>

/** Renglón de equivalencias: dos refacciones (código o número de parte). */
export const equivalenceImportRowSchema = z.object({
  a: z.string().trim().min(1, 'Falta la primera refacción'),
  b: z.string().trim().min(1, 'Falta la segunda refacción'),
})
export const importEquivalencesSchema = z.object({ rows: equivalenceImportRowSchema.array().min(1).max(5000) })
export type ImportEquivalencesInput = z.output<typeof importEquivalencesSchema>

export const importResultSchema = z.object({
  imported: z.number().int(),
  errors: z.array(z.object({ row: z.number().int(), message: z.string() })),
})
export type ImportResult = z.infer<typeof importResultSchema>

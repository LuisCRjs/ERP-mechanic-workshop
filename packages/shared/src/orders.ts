import { z } from 'zod'
import { customerInputSchema } from './customers.ts'
import { partUnitSchema } from './inventory.ts'
import { optionalText } from './fields.ts'
import { orderInvoiceSchema } from './invoices.ts'
import { saleGroupSchema } from './sales.ts'
import { quoteSchema } from './quotes.ts'
import { vehicleInputSchema } from './vehicles.ts'

/** Máquina de estados de la orden de servicio. Las transiciones permitidas están en `order-status.ts`. */
export const ORDER_STATUSES = [
  'reception',
  'diagnosis',
  'quote',
  'approved',
  'in_progress',
  'finished',
  'delivered',
  'cancelled',
] as const
export const orderStatusSchema = z.enum(ORDER_STATUSES)
export type OrderStatus = z.infer<typeof orderStatusSchema>

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  reception: 'Recepción',
  diagnosis: 'Diagnóstico',
  quote: 'Cotización',
  approved: 'Aprobada',
  in_progress: 'En proceso',
  finished: 'Terminada',
  delivered: 'Entregada',
  cancelled: 'Cancelada',
}

/**
 * Estados en los que la orden ya no se edita. Además, con factura vigente no
 * regresa ni se cancela (`statusBlocker`).
 */
export const CLOSED_ORDER_STATUSES: readonly OrderStatus[] = ['delivered', 'cancelled']
export const isOrderEditable = (status: OrderStatus) => !CLOSED_ORDER_STATUSES.includes(status)
/** Orden abierta: todavía no se entrega ni se cancela. */
export const isOrderOpen = isOrderEditable

/** Estados en que las refacciones de la orden ya salieron del almacén. */
export const STOCK_ISSUED_STATUSES: readonly OrderStatus[] = ['finished', 'delivered']

/**
 * Las partidas y el descuento se editan mientras la orden esté abierta y sin
 * terminar: al terminar, las refacciones salen del almacén y la cotización se
 * bloquea hasta regresarla a en proceso.
 */
export const isQuoteEditable = (status: OrderStatus) => isOrderEditable(status) && !STOCK_ISSUED_STATUSES.includes(status)

export const FUEL_LEVELS = ['empty', 'quarter', 'half', 'three_quarters', 'full'] as const
export const fuelLevelSchema = z.enum(FUEL_LEVELS, { error: 'Nivel de gasolina inválido' })
export type FuelLevel = z.infer<typeof fuelLevelSchema>

export const FUEL_LEVEL_LABELS: Record<FuelLevel, string> = {
  empty: 'Reserva',
  quarter: '1/4',
  half: '1/2',
  three_quarters: '3/4',
  full: 'Lleno',
}

/** Objetos que se revisan al recibir el vehículo. */
export const BELONGINGS = [
  'spare_tire',
  'jack',
  'tools',
  'stereo',
  'floor_mats',
  'fuel_cap',
  'antenna',
  'warning_triangles',
  'registration_card',
  'emissions_sticker',
  'side_mirrors',
  'rearview_mirror',
  'lighter',
  'tires',
  'hubcaps',
  'valuables',
  'check_engine',
] as const
export const belongingSchema = z.enum(BELONGINGS)
export type Belonging = z.infer<typeof belongingSchema>

export const BELONGING_LABELS: Record<Belonging, string> = {
  spare_tire: 'Llanta de refacción',
  jack: 'Gato',
  tools: 'Herramienta',
  stereo: 'Estéreo',
  floor_mats: 'Tapetes',
  fuel_cap: 'Tapón de gasolina',
  antenna: 'Antena',
  warning_triangles: 'Triángulos',
  registration_card: 'Tarjeta de circulación',
  emissions_sticker: 'Verificación',
  side_mirrors: 'Espejos',
  rearview_mirror: 'Retrovisor',
  lighter: 'Encendedor',
  tires: 'Llantas',
  hubcaps: 'Tapones de rueda',
  valuables: 'Objetos de valor',
  check_engine: 'Check engine prendido',
}

export const MAX_MILEAGE = 2_000_000

/**
 * Kilometraje obligatorio. Acepta texto (formulario, con comas o espacios: "85,300")
 * o número (lo que manda el front ya validado), para que el esquema sea idempotente.
 */
export const mileageSchema = z
  .union([z.string(), z.number()])
  .transform((v) => {
    if (typeof v === 'number') return v
    const digits = v.replace(/[\s,]/g, '')
    return digits === '' ? undefined : Number(digits)
  })
  .pipe(
    z
      .number({ error: (i) => (i.input === undefined ? 'El kilometraje es obligatorio' : 'Kilometraje inválido') })
      .int('Kilometraje inválido')
      .min(0, 'Kilometraje inválido')
      .max(MAX_MILEAGE, 'Kilometraje inválido'),
  )

/** Datos de recepción que se pueden corregir mientras la orden no esté cerrada. */
export const orderReceptionSchema = z.object({
  mileage: mileageSchema,
  /** Opcional: va en la sección de detalles, que puede quedar contraída. */
  fuelLevel: fuelLevelSchema.nullable(),
  /** Motivo de la visita: lo que pide o reporta el cliente ("Servicio de 60,000 km", "Ruido al frenar"). Opcional. */
  reason: optionalText(2000),
  /** Objetos presentes en el vehículo, del checklist. Sin duplicados y en el orden del checklist. */
  belongings: belongingSchema
    .array()
    .transform((list) => BELONGINGS.filter((b) => list.includes(b))),
  /** Otros objetos que deja el cliente (silla de bebé, lentes…). */
  otherBelongings: optionalText(500),
  /** Golpes, rayones y detalles visibles al recibirlo. */
  damageNotes: optionalText(2000),
})
export type OrderReceptionInput = z.output<typeof orderReceptionSchema>

/** Dueño del vehículo nuevo: un cliente registrado o uno que se da de alta al recibirlo. */
export const ownerChoiceSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('existing'), id: z.uuid('Elige un cliente') }),
  z.object({ mode: z.literal('new'), data: customerInputSchema }),
])

/** Vehículo de la orden: uno registrado o uno que se da de alta al recibirlo. */
export const vehicleChoiceSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('existing'), id: z.uuid('Elige un vehículo') }),
  z.object({
    mode: z.literal('new'),
    data: vehicleInputSchema.omit({ customerId: true }).extend({ owner: ownerChoiceSchema }),
  }),
])
export type VehicleChoice = z.output<typeof vehicleChoiceSchema>

/**
 * Recepción. Si el vehículo (y su dueño) son nuevos, la API los da de alta junto
 * con la orden, en una sola transacción.
 */
export const createOrderSchema = orderReceptionSchema.extend({ vehicle: vehicleChoiceSchema })
/** Lo que llena el formulario. */
export type OrderFormValues = z.input<typeof createOrderSchema>
/** Lo que recibe la API ya validado y normalizado. */
export type CreateOrderInput = z.output<typeof createOrderSchema>

/** Formulario de edición de la recepción (sin vehículo). */
export type OrderReceptionFormValues = z.input<typeof orderReceptionSchema>

export const updateOrderSchema = orderReceptionSchema
export type UpdateOrderInput = OrderReceptionInput

export const ORDERS_PER_PAGE = 20
/** Filas por página que se pueden elegir en las tablas de órdenes. */
export const ORDER_PAGE_SIZES = [20, 50, 100] as const

export const searchOrdersSchema = z.object({
  /** Folio ("123", "OS-000123"), placas, vehículo o cliente. */
  q: z.string().trim().max(100).optional().catch(undefined),
  status: orderStatusSchema.optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  /** Filas por página (20, 50 o 100); sin valor, `ORDERS_PER_PAGE`. */
  perPage: z.coerce
    .number()
    .refine((n) => (ORDER_PAGE_SIZES as readonly number[]).includes(n))
    .optional()
    .catch(undefined),
  /** Solo las órdenes de este vehículo. */
  vehicleId: z.uuid().optional().catch(undefined),
  /** Solo las órdenes de este cliente. */
  customerId: z.uuid().optional().catch(undefined),
})
export type SearchOrdersInput = z.infer<typeof searchOrdersSchema>

export const mechanicSchema = z.object({ id: z.uuid(), name: z.string() })
export type Mechanic = z.infer<typeof mechanicSchema>

/** Avance escrito durante el trabajo. No se edita ni se borra. */
export const orderNoteSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  author: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
})
export type OrderNote = z.infer<typeof orderNoteSchema>

export const orderSchema = z.object({
  id: z.uuid(),
  /** Consecutivo por taller. En pantalla: `formatOrderNumber`. */
  number: z.number().int(),
  status: orderStatusSchema,
  /** Solo en órdenes canceladas: estado que tenían al cancelarse (al reabrirlas vuelven a él). */
  statusBeforeCancel: orderStatusSchema.nullable(),
  /** Solo en órdenes canceladas: por qué se canceló. */
  cancelReason: z.string().nullable(),
  /** Cliente al momento de recibir el vehículo (aunque después cambie de dueño). */
  customerId: z.uuid(),
  customer: z.object({ id: z.uuid(), name: z.string(), phone: z.string() }),
  vehicleId: z.uuid(),
  vehicle: z.object({
    id: z.uuid(),
    make: z.string(),
    model: z.string(),
    year: z.number().int().nullable(),
    plates: z.string().nullable(),
    vin: z.string().nullable(),
    unitNumber: z.string().nullable(),
  }),
  mileage: z.number().int(),
  fuelLevel: fuelLevelSchema.nullable(),
  reason: z.string().nullable(),
  belongings: belongingSchema.array(),
  otherBelongings: z.string().nullable(),
  damageNotes: z.string().nullable(),
  /** Lo que el mecánico encontró: la falla o, en un preventivo, la revisión. */
  diagnosis: z.string().nullable(),
  /** Mecánico responsable; null = sin asignar. */
  mechanic: mechanicSchema.nullable(),
  /** Quién del mostrador está atendiendo el pendiente ("Lo tomo yo"); se limpia al cambiar de lista. */
  takenBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** Cuándo se le envió la cotización al cliente (solo en `quote`). */
  quoteSentAt: z.coerce.date().nullable(),
  statusChangedAt: z.coerce.date(),
  /** Quién recibió el vehículo. */
  receivedBy: z.object({ id: z.uuid(), name: z.string() }),
  /** Total de la cotización con IVA. */
  total: z.string(),
  /** Positivo: lo que debe el cliente; negativo: lo que se le debe devolver (ver `orderBalance`). */
  balance: z.string(),
  /** Cuándo se entregó (solo en entregadas). */
  deliveredAt: z.coerce.date().nullable(),
  /** Factura vigente o en proceso; null si no tiene (o se canceló). */
  invoice: orderInvoiceSchema.nullable(),
  /** Si el cliente quiere factura; null = no se le ha preguntado. */
  wantsInvoice: z.boolean().nullable(),
  /** Qué comprobante le toca (`saleGroup`); null mientras no sea una venta. */
  saleGroup: saleGroupSchema.nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Order = z.infer<typeof orderSchema>

/** Orden con su cotización (partidas, descuento global y totales) y los avances del trabajo. */
export const orderDetailSchema = orderSchema.extend({
  quote: quoteSchema,
  notes: orderNoteSchema.array(),
})
export type OrderDetail = z.infer<typeof orderDetailSchema>

export const orderListSchema = z.object({
  items: orderSchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type OrderList = z.infer<typeof orderListSchema>

/** 123 → "OS-000123" */
export const formatOrderNumber = (n: number) => `OS-${String(n).padStart(6, '0')}`

/** "OS-000123", "os123", "#123" o "123" → 123. Si no parece folio, null. */
export function parseOrderNumber(text: string): number | null {
  const m = /^(?:#|os-?)?0*(\d{1,9})$/i.exec(text.trim())
  return m ? Number(m[1]) : null
}

/** Refacción que se le puso antes a un vehículo (historial por placas). */
export const vehiclePartHistorySchema = z.object({
  partId: z.uuid(),
  description: z.string(),
  quantity: z.string(),
  orderId: z.uuid(),
  orderNumber: z.number().int(),
  date: z.coerce.date(),
})
export type VehiclePartHistory = z.infer<typeof vehiclePartHistorySchema>

/**
 * Refacción del catálogo en la orden y cuánto ha salido del almacén por ella
 * (`GET /api/orders/:id/stock`). `stock` es la existencia actual.
 */
export const orderStockLineSchema = z.object({
  itemId: z.uuid(),
  partId: z.uuid(),
  description: z.string(),
  code: z.string(),
  unit: partUnitSchema,
  quantity: z.string(),
  issued: z.string(),
  stock: z.string(),
})
export type OrderStockLine = z.infer<typeof orderStockLineSchema>

/** Una venta en las listas de Facturas, con el día en que se terminó de pagar. */
export const saleSchema = orderSchema.extend({ paidOn: z.string().nullable() })
export type Sale = z.infer<typeof saleSchema>
/** Ventas sin factura. `toInvoice` son todas las que faltan; las otras, las pagadas en el mes. */
export const salesSchema = z.object({ toInvoice: saleSchema.array(), public: saleSchema.array(), note: saleSchema.array() })
export type Sales = z.infer<typeof salesSchema>

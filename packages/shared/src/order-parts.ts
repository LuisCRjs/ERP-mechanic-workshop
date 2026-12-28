import { z } from 'zod'
import { optionalText } from './fields.ts'
import { partUnitSchema } from './inventory.ts'
import { stockQuantitySchema } from './money.ts'
import { orderStatusSchema } from './orders.ts'

/*
 * Seguimiento de las refacciones de una orden aprobada: qué hay en almacén, qué
 * falta pedir, qué viene en camino y qué ya llegó, aunque falte capturar su factura.
 */

/** Situación de la refacción en la orden. Si una parte falta, cuenta lo que falta. */
export const PART_SITUATIONS = ['in_stock', 'to_order', 'ordered', 'arrived'] as const
export const partSituationSchema = z.enum(PART_SITUATIONS)
export type PartSituation = z.infer<typeof partSituationSchema>
export const PART_SITUATION_LABELS: Record<PartSituation, string> = {
  in_stock: 'En almacén',
  to_order: 'Por pedir',
  ordered: 'Pedida',
  arrived: 'Ya llegó',
}
/** El mecánico ya la puede instalar. */
export const isPartReady = (s: PartSituation) => s === 'in_stock' || s === 'arrived'

export const PART_REQUEST_STATUSES = ['ordered', 'arrived', 'rejected', 'cancelled'] as const
export const partRequestStatusSchema = z.enum(PART_REQUEST_STATUSES)
export type PartRequestStatus = z.infer<typeof partRequestStatusSchema>

export const PART_ORDER_METHODS = ['whatsapp', 'pickup'] as const
export const partOrderMethodSchema = z.enum(PART_ORDER_METHODS)
export type PartOrderMethod = z.infer<typeof partOrderMethodSchema>
export const PART_ORDER_METHOD_LABELS: Record<PartOrderMethod, string> = { whatsapp: 'WhatsApp', pickup: 'Van por ella' }

/** Qué se hizo con la pieza que no le quedó. */
export const PART_RESOLUTIONS = ['returned', 'kept'] as const
export const PRICE_REVIEWS = ['pending', 'kept', 'reauthorized'] as const

export const orderPartsInputSchema = z.object({
  supplierId: z.uuid('Elige el proveedor'),
  method: partOrderMethodSchema,
  /** Para cuándo la prometió el proveedor. */
  promisedOn: z
    .string()
    .nullable()
    .transform((v) => v || null)
    .pipe(z.iso.date('Fecha inválida').nullable()),
  /** Ya está en el taller: se registra el pedido y la llegada de una vez. */
  arrived: z.boolean(),
  items: z
    .array(z.object({ orderId: z.uuid(), itemId: z.uuid(), quantity: stockQuantitySchema() }))
    .min(1, 'Elige al menos una pieza')
    .max(100),
})
export type OrderPartsFormValues = z.input<typeof orderPartsInputSchema>
export type OrderPartsInput = z.output<typeof orderPartsInputSchema>

/** Lo que el mostrador hace con una pieza pedida. */
export const PART_REQUEST_ACTIONS = ['arrived', 'not_arrived', 'cancel', 'captured', 'returned', 'kept'] as const
export const partRequestActionSchema = z.object({ action: z.enum(PART_REQUEST_ACTIONS) })
export type PartRequestAction = (typeof PART_REQUEST_ACTIONS)[number]

export const partPriceDecisionSchema = z.object({ decision: z.enum(['keep', 'reauthorize']) })
export type PartPriceDecision = z.infer<typeof partPriceDecisionSchema>['decision']

export const rejectPartSchema = z.object({
  note: z.string().trim().min(1, 'Escribe por qué no le queda').max(500, 'Máximo 500 caracteres'),
})
export type RejectPartInput = z.output<typeof rejectPartSchema>

export const orderPartTrackSchema = z.object({
  itemId: z.uuid(),
  partId: z.uuid(),
  description: z.string(),
  quantity: z.string(),
  situation: partSituationSchema,
  /** Cuánto falta por pedir. */
  missing: z.string(),
  /** Cuándo llega la que más tarda, si se sabe. */
  promisedOn: z.string().nullable(),
})
export type OrderPartTrack = z.infer<typeof orderPartTrackSchema>

const pendingPartBase = z.object({
  order: z.object({
    id: z.uuid(),
    number: z.number().int(),
    status: orderStatusSchema,
    vehicle: z.object({ make: z.string(), model: z.string(), year: z.number().int().nullable(), plates: z.string().nullable(), engine: z.string().nullable() }),
    takenBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  }),
  itemId: z.uuid().nullable(),
  part: z.object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    brandName: z.string().nullable(),
    partNumber: z.string().nullable(),
    unit: partUnitSchema,
  }),
  description: z.string(),
  quantity: z.string(),
  /** Proveedor al que se pidió o, si falta pedirla, el que se propone. */
  supplier: z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() }).nullable(),
  since: z.coerce.date(),
})
export const partToOrderSchema = pendingPartBase.extend({ itemId: z.uuid() })
export type PartToOrder = z.infer<typeof partToOrderSchema>

export const partRequestSchema = pendingPartBase.extend({
  id: z.uuid(),
  status: partRequestStatusSchema,
  method: partOrderMethodSchema.nullable(),
  promisedOn: z.string().nullable(),
  overdue: z.boolean(),
  /** Su entrada ya está registrada. */
  captured: z.boolean(),
  /** Por qué no le quedó. */
  note: z.string().nullable(),
  resolution: z.enum(PART_RESOLUTIONS).nullable(),
  /** Lo que costó y lo que se consideró al cotizar, por unidad y sin IVA. */
  unitCost: z.string().nullable(),
  quotedCost: z.string().nullable(),
  priceReview: z.enum(PRICE_REVIEWS).nullable(),
})
export type PartRequest = z.infer<typeof partRequestSchema>

export const pendingPartsSchema = z.object({ toOrder: partToOrderSchema.array(), requests: partRequestSchema.array() })
export type PendingParts = z.infer<typeof pendingPartsSchema>

export const PART_REQUEST_LISTS = ['to_arrive', 'to_capture', 'to_return'] as const
export type PartRequestList = (typeof PART_REQUEST_LISTS)[number]

/** Lista en la que está una pieza pedida; null si ya no espera nada del mostrador. */
export function partRequestList(r: Pick<PartRequest, 'status' | 'captured' | 'resolution'>): PartRequestList | null {
  if (r.status === 'ordered') return 'to_arrive'
  if (r.status === 'rejected' && !r.resolution) return 'to_return'
  // La que no le quedó pero se queda en el taller también entra al almacén con su factura.
  const inShop = r.status === 'arrived' || (r.status === 'rejected' && r.resolution === 'kept')
  return inShop && !r.captured ? 'to_capture' : null
}

/** Texto del pedido para el proveedor, agrupado por vehículo. No lleva datos del cliente. */
export function supplierMessage(rows: Pick<PartToOrder, 'order' | 'part' | 'quantity'>[], workshopName: string): string {
  const groups = new Map<string, { title: string; lines: string[] }>()
  for (const { order, part, quantity } of rows) {
    const v = order.vehicle
    const title = [v.make, v.model, v.year, v.engine ? `motor ${v.engine}` : null].filter(Boolean).join(' ')
    const g = groups.get(order.id) ?? { title, lines: [] }
    const detail = [part.brandName, part.partNumber].filter(Boolean).join(' ')
    g.lines.push(`- ${Number(quantity)} × ${part.name}${detail ? ` (${detail})` : ''}`)
    groups.set(order.id, g)
  }
  const body = [...groups.values()].map((g) => `${g.title}\n${g.lines.join('\n')}`).join('\n\n')
  return `Hola, somos ${workshopName}. Necesitamos:\n\n${body}\n\n¿Las tienen, en cuánto salen y para cuándo?`
}

/** Enlace que abre WhatsApp con el mensaje escrito; el usuario lo envía. Los teléfonos son de 10 dígitos (México). */
export const whatsappUrl = (phone: string | null, text: string) =>
  `https://wa.me/${phone ? `52${phone}` : ''}?text=${encodeURIComponent(text)}`

export const PART_STEPS = [
  'ordered', 'arrived', 'not_arrived', 'cancelled', 'captured', 'rejected', 'returned', 'kept', 'price_kept', 'price_reauthorized',
] as const
/** Evento del historial de la orden sobre una pieza. */
export const partStepSchema = z.object({
  step: z.enum(PART_STEPS),
  description: z.string(),
  quantity: z.string(),
  supplier: z.string().nullable().optional(),
  note: optionalText(500).optional(),
})

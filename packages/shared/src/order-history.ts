import { z } from 'zod'
import { FUEL_LEVEL_LABELS, BELONGING_LABELS, type Belonging, type FuelLevel, orderStatusSchema } from './orders.ts'
import { CANCEL_MOTIVES } from './invoices.ts'
import { partStepSchema } from './order-parts.ts'
import { customerPaymentKindSchema } from './payments.ts'
import { discountTypeSchema, itemKindSchema, laborModeSchema } from './quotes.ts'
import { customerPaymentMethodSchema } from './sales.ts'
import { INSPECTION_RESULTS, PHOTO_STAGES, WORK_STOPS } from './work-tracking.ts'

/*
 * Historial de la orden: lo que la bitácora de auditoría (`audit_log`) guarda de
 * ella. Cada evento lleva quién lo hizo, cuándo y un `data` según la acción.
 */

/** Tipo de entidad con que las órdenes se registran en la bitácora. */
export const ORDER_AUDIT_ENTITY = 'service_order'

/** Valor antes y después de un campo modificado. */
const fieldChangeSchema = z.object({ from: z.unknown(), to: z.unknown() })
const changesSchema = z.record(z.string(), fieldChangeSchema)
export type FieldChanges = z.infer<typeof changesSchema>

/** Datos de una partida al momento del evento. */
export const itemSnapshotSchema = z.object({
  kind: itemKindSchema,
  laborMode: laborModeSchema.nullable(),
  description: z.string(),
  quantity: z.string(),
  unitPrice: z.string(),
  discountPercent: z.string(),
})
export type ItemSnapshot = z.infer<typeof itemSnapshotSchema>

/** Refacción que salió o regresó al almacén con un cambio de estado. */
export const stockLineSnapshotSchema = z.object({ description: z.string(), quantity: z.string() })
export type StockLineSnapshot = z.infer<typeof stockLineSnapshotSchema>

/** Descuento global como se guarda (sin transformar). */
export const discountSnapshotSchema = z.object({ type: z.union([z.literal('none'), discountTypeSchema]), value: z.string().optional() })
export type DiscountSnapshot = z.infer<typeof discountSnapshotSchema>

/** Cobro o devolución al momento del evento. */
export const paymentSnapshotSchema = z.object({
  paymentId: z.uuid(),
  kind: customerPaymentKindSchema,
  method: customerPaymentMethodSchema,
  amount: z.string(),
})
export type PaymentSnapshot = z.infer<typeof paymentSnapshotSchema>

/** Acción y datos de un evento, sin quién ni cuándo: lo que el módulo de órdenes registra. */
export const orderEventDataSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('created'), data: z.object({}) }),
  z.object({ action: z.literal('reception_updated'), data: z.object({ changes: changesSchema }) }),
  z.object({
    action: z.literal('status_changed'),
    data: z.object({
      from: orderStatusSchema,
      to: orderStatusSchema,
      reason: z.string().nullable(),
      /** Refacciones que salieron del almacén o regresaron con el cambio. */
      stock: z.object({ out: stockLineSnapshotSchema.array(), returned: stockLineSnapshotSchema.array() }).optional(),
      /** Solo al entregar con saldo pendiente (a crédito): lo que quedó a deber. */
      creditBalance: z.string().optional(),
    }),
  }),
  z.object({
    action: z.literal('item_added'),
    data: z.object({
      item: itemSnapshotSchema,
      /** Cómo lo había pedido el mecánico, si salió de su pedido. */
      requested: z.string().optional(),
    }),
  }),
  z.object({ action: z.literal('item_updated'), data: z.object({ item: itemSnapshotSchema, changes: changesSchema }) }),
  z.object({ action: z.literal('item_removed'), data: z.object({ item: itemSnapshotSchema }) }),
  z.object({
    action: z.literal('discount_changed'),
    data: z.object({ from: discountSnapshotSchema, to: discountSnapshotSchema }),
  }),
  /** Mecánico responsable, por nombre (null = sin asignar). */
  z.object({
    action: z.literal('mechanic_assigned'),
    data: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  }),
  z.object({
    action: z.literal('diagnosis_updated'),
    data: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  }),
  z.object({ action: z.literal('quote_sent'), data: z.object({ sent: z.boolean() }) }),
  z.object({ action: z.literal('pending_taken'), data: z.object({ taken: z.boolean() }) }),
  /** Seguimiento de una refacción: pedida, llegó, no le quedó… */
  z.object({ action: z.literal('part_tracking'), data: partStepSchema }),
  z.object({
    action: z.literal('work_timer'),
    data: z.object({ step: z.enum(['paused', 'resumed']), reason: z.enum(WORK_STOPS).nullable(), note: z.string().nullable() }),
  }),
  /** Pedido genérico del mecánico. */
  z.object({
    action: z.literal('drafts_added'),
    data: z.object({
      items: z.object({ kind: itemKindSchema, description: z.string(), quantity: z.string() }).array(),
      /** Si salió de un paquete de servicio. */
      package: z.string().optional(),
    }),
  }),
  /** Lo quitó el mecánico (sin motivo) o el mostrador decidió no agregarlo. */
  z.object({ action: z.literal('draft_removed'), data: z.object({ description: z.string(), reason: z.string().nullable() }) }),
  z.object({ action: z.literal('task_done'), data: z.object({ description: z.string(), done: z.boolean() }) }),
  z.object({
    action: z.literal('inspection_updated'),
    data: z.object({
      point: z.string(),
      from: z.enum(INSPECTION_RESULTS).nullable(),
      to: z.enum(INSPECTION_RESULTS).nullable(),
      note: z.string().nullable(),
    }),
  }),
  z.object({ action: z.literal('photo_added'), data: z.object({ stage: z.enum(PHOTO_STAGES) }) }),
  z.object({ action: z.literal('photo_removed'), data: z.object({ stage: z.enum(PHOTO_STAGES) }) }),
  z.object({ action: z.literal('note_added'), data: z.object({ text: z.string() }) }),
  /** Cobros y devoluciones (los registra el módulo `payments`). */
  z.object({ action: z.literal('payment_created'), data: paymentSnapshotSchema }),
  z.object({ action: z.literal('payment_cancelled'), data: paymentSnapshotSchema.extend({ reason: z.string() }) }),
  /** Contestó si quiere factura. */
  z.object({ action: z.literal('invoice_choice'), data: z.object({ wants: z.boolean() }) }),
  z.object({ action: z.literal('sale_note_created'), data: z.object({ number: z.number().int() }) }),
  /** Facturas (las registra el módulo `invoices`). */
  z.object({ action: z.literal('invoice_issued'), data: z.object({ number: z.number().int(), total: z.string() }) }),
  z.object({
    action: z.literal('invoice_cancelled'),
    data: z.object({
      number: z.number().int(),
      motive: z.enum(CANCEL_MOTIVES),
      /** `requested`: falta que el cliente acepte; `rejected`: no aceptó y sigue vigente. */
      result: z.enum(['cancelled', 'requested', 'rejected']),
    }),
  }),
  /** Se le mandó por correo al cliente una factura o un complemento de pago. */
  z.object({
    action: z.literal('document_emailed'),
    data: z.object({ kind: z.enum(['invoice', 'complement']), number: z.number().int(), to: z.string() }),
  }),
  /** Complementos de pago de esas facturas. */
  z.object({
    action: z.literal('complement_issued'),
    data: z.object({ number: z.number().int(), invoiceNumber: z.number().int(), amount: z.string() }),
  }),
  z.object({
    action: z.literal('complement_cancelled'),
    data: z.object({ number: z.number().int(), motive: z.enum(CANCEL_MOTIVES), result: z.enum(['cancelled', 'requested', 'rejected']) }),
  }),
])
export type OrderEventData = z.infer<typeof orderEventDataSchema>
export type OrderEventAction = OrderEventData['action']

const eventMetaSchema = z.object({
  id: z.uuid(),
  at: z.coerce.date(),
  actor: z.object({ id: z.uuid(), name: z.string() }),
})

/** Evento del historial tal como lo devuelve `GET /api/orders/:id/history`. */
export const orderEventSchema = z.intersection(eventMetaSchema, orderEventDataSchema)
export type OrderEvent = z.infer<typeof orderEventSchema>

export const orderHistorySchema = orderEventSchema.array()

/** Nombre en pantalla de los campos de recepción. */
export const RECEPTION_FIELD_LABELS: Record<string, string> = {
  mileage: 'Kilometraje',
  fuelLevel: 'Gasolina',
  reason: 'Motivo',
  belongings: 'Objetos en el vehículo',
  otherBelongings: 'Otros objetos',
  damageNotes: 'Golpes y daños',
}

/** Nombre en pantalla de los campos de una partida. */
export const ITEM_FIELD_LABELS: Record<string, string> = {
  kind: 'Tipo',
  laborMode: 'Cobro',
  description: 'Descripción',
  quantity: 'Cantidad',
  unitPrice: 'Precio unitario',
  discountPercent: 'Descuento',
}

/** Valor de un campo de recepción en texto para el historial. */
export function receptionValueText(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (field === 'mileage' && typeof value === 'number') return `${value.toLocaleString('es-MX')} km`
  if (field === 'fuelLevel') return FUEL_LEVEL_LABELS[value as FuelLevel] ?? String(value)
  if (field === 'belongings' && Array.isArray(value)) {
    return value.length ? value.map((b) => BELONGING_LABELS[b as Belonging] ?? String(b)).join(', ') : 'Ninguno'
  }
  return String(value)
}

/**
 * Campos que cambiaron entre `before` y `after` (solo las claves de `fields`).
 * Compara por valor (los arreglos también).
 */
export function diffFields<T extends Record<string, unknown>>(before: T, after: T, fields: readonly (keyof T & string)[]) {
  const changes: FieldChanges = {}
  for (const f of fields) {
    if (JSON.stringify(before[f]) !== JSON.stringify(after[f])) changes[f] = { from: before[f], to: after[f] }
  }
  return changes
}

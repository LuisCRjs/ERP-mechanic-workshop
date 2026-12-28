import { z } from 'zod'
import { optionalText } from './fields.ts'
import { belongingSchema, isOrderEditable, type OrderStatus, orderNoteSchema, orderStatusSchema } from './orders.ts'
import { partSituationSchema } from './order-parts.ts'
import { inspectionEntrySchema, orderPhotoSchema, workTimerSchema } from './work-tracking.ts'
import { itemDraftSchema } from './item-drafts.ts'
import { itemKindSchema, laborModeSchema } from './quotes.ts'

/*
 * Trabajo del taller en la orden: mecánico responsable, diagnóstico (o revisión,
 * en un servicio preventivo) y avances. La vista del mecánico (`WorkOrder`) no
 * lleva precios, saldos ni teléfono del cliente.
 */

/** null = sin asignar. */
export const assignMechanicSchema = z.object({ mechanicId: z.uuid('Elige un mecánico').nullable() })
export type AssignMechanicInput = z.output<typeof assignMechanicSchema>

export const orderDiagnosisSchema = z.object({ diagnosis: optionalText(5000) })
export type OrderDiagnosisFormValues = z.input<typeof orderDiagnosisSchema>
export type OrderDiagnosisInput = z.output<typeof orderDiagnosisSchema>

export const orderNoteInputSchema = z.object({
  text: z.string().trim().min(1, 'Escribe el avance').max(2000, 'Máximo 2000 caracteres'),
})
export type OrderNoteInput = z.output<typeof orderNoteInputSchema>

export const workOrderSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  status: orderStatusSchema,
  customerName: z.string(),
  vehicle: z.object({
    make: z.string(),
    model: z.string(),
    year: z.number().int().nullable(),
    plates: z.string().nullable(),
    vin: z.string().nullable(),
    unitNumber: z.string().nullable(),
    color: z.string().nullable(),
    engine: z.string().nullable(),
  }),
  mileage: z.number().int(),
  reason: z.string().nullable(),
  belongings: belongingSchema.array(),
  otherBelongings: z.string().nullable(),
  damageNotes: z.string().nullable(),
  diagnosis: z.string().nullable(),
  createdAt: z.coerce.date(),
  /** Refacciones que todavía no están en el taller; null si la orden no está aprobada. */
  missingParts: z.number().int().nullable(),
  timer: workTimerSchema,
  /** Lo que pidió y el mostrador todavía no elige ni descarta. */
  pendingDrafts: z.number().int(),
})
export type WorkOrder = z.infer<typeof workOrderSchema>

/** Partida sin precios: qué se le va a poner o hacer. */
export const workItemSchema = z.object({
  id: z.uuid(),
  kind: itemKindSchema,
  laborMode: laborModeSchema.nullable(),
  description: z.string(),
  quantity: z.string(),
  /** Solo refacciones de una orden aprobada: si ya la tiene o cuándo llega. */
  part: z.object({ situation: partSituationSchema, promisedOn: z.string().nullable() }).nullable(),
  /** Mano de obra que el mecánico marcó como hecha. */
  done: z.boolean(),
})
export type WorkItem = z.infer<typeof workItemSchema>

export const workOrderDetailSchema = workOrderSchema.extend({
  items: workItemSchema.array(),
  notes: orderNoteSchema.array(),
  drafts: itemDraftSchema.array(),
  inspection: inspectionEntrySchema.array(),
  photos: orderPhotoSchema.array(),
})
export type WorkOrderDetail = z.infer<typeof workOrderDetailSchema>

/** El diagnóstico y los avances se escriben mientras la orden no se entregue ni se cancele. */
export const isWorkEditable = (status: OrderStatus) => isOrderEditable(status)

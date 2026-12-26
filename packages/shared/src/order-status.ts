import { z } from 'zod'
import { optionalText } from './fields.ts'
import {
  CLOSED_ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  orderStatusSchema,
  STOCK_ISSUED_STATUSES,
} from './orders.ts'
import type { Role } from './users.ts'

/*
 * Flujo de estados de la orden de servicio.
 *
 * - Avanza uno o varios pasos de golpe (un trabajo sencillo puede ir de
 *   recepción a en proceso) y regresa un solo paso para corregir un error.
 * - Se cancela desde cualquier estado abierto, con motivo.
 * - Entregada y cancelada cierran la orden. Solo el Administrador la reabre, con
 *   motivo: la entregada vuelve a terminada y la cancelada al estado que tenía.
 */

/** Camino normal de la orden, en orden. `cancelled` queda fuera: se llega desde cualquier estado abierto. */
export const ORDER_FLOW = [
  'reception',
  'diagnosis',
  'quote',
  'approved',
  'in_progress',
  'finished',
  'delivered',
] as const satisfies readonly OrderStatus[]

export type StatusChangeKind = 'forward' | 'back' | 'cancel' | 'reopen'

export type StatusChange = {
  to: OrderStatus
  kind: StatusChangeKind
  /** Cancelar y reabrir piden motivo; avanzar o regresar, solo una nota opcional. */
  reasonRequired: boolean
}

/** Roles que pueden reabrir una orden entregada o cancelada. */
export const REOPEN_ROLES: readonly Role[] = ['admin']

/**
 * Pasos que da el mecánico en sus órdenes: empieza el diagnóstico (o la revisión),
 * lo manda a cotizar, empieza el trabajo ya aprobado y lo termina. Aprobar,
 * entregar, regresar y cancelar son del mostrador.
 */
const MECHANIC_STEPS: Partial<Record<OrderStatus, OrderStatus>> = {
  reception: 'diagnosis',
  diagnosis: 'quote',
  approved: 'in_progress',
  in_progress: 'finished',
}

const isClosed = (status: OrderStatus) => CLOSED_ORDER_STATUSES.includes(status)

/** Estado al que vuelve una orden cerrada si se reabre. */
export function reopenTarget(order: { status: OrderStatus; statusBeforeCancel: OrderStatus | null }): OrderStatus | null {
  if (order.status === 'delivered') return 'finished'
  if (order.status === 'cancelled') return order.statusBeforeCancel ?? 'reception'
  return null
}

/** Cambios de estado que `role` puede hacer sobre la orden, en el orden en que se ofrecen. */
export function statusChanges(
  order: { status: OrderStatus; statusBeforeCancel: OrderStatus | null },
  role: Role,
): StatusChange[] {
  if (role === 'mechanic') {
    const to = MECHANIC_STEPS[order.status]
    return to ? [{ to, kind: 'forward', reasonRequired: false }] : []
  }
  if (isClosed(order.status)) {
    const to = reopenTarget(order)
    return to && REOPEN_ROLES.includes(role) ? [{ to, kind: 'reopen', reasonRequired: true }] : []
  }
  const i = ORDER_FLOW.indexOf(order.status as (typeof ORDER_FLOW)[number])
  const changes: StatusChange[] = ORDER_FLOW.slice(i + 1).map((to) => ({ to, kind: 'forward', reasonRequired: false }))
  const previous = ORDER_FLOW[i - 1]
  if (previous) changes.push({ to: previous, kind: 'back', reasonRequired: false })
  changes.push({ to: 'cancelled', kind: 'cancel', reasonRequired: true })
  return changes
}

/** Texto del botón o la opción de menú para un cambio de estado. */
export function statusChangeLabel({ to, kind }: Pick<StatusChange, 'to' | 'kind'>): string {
  switch (kind) {
    case 'forward':
      return `Pasar a ${ORDER_STATUS_LABELS[to]}`
    case 'back':
      return `Regresar a ${ORDER_STATUS_LABELS[to]}`
    case 'cancel':
      return 'Cancelar orden'
    case 'reopen':
      return 'Reabrir orden'
  }
}

/** Cancelar o reabrir: piden motivo. Se deduce de los estados, sin depender del rol. */
export const statusChangeNeedsReason = (from: OrderStatus, to: OrderStatus) => to === 'cancelled' || isClosed(from)

const isIssued = (status: OrderStatus) => STOCK_ISSUED_STATUSES.includes(status)

/**
 * Qué pasa con las refacciones del almacén al cambiar de estado:
 * - `issue`: salen (llega a terminada o entregada, avanzando o al reabrir una cancelada).
 * - `return`: se reponen todas (una terminada regresa a en proceso).
 * - `ask`: se cancela una terminada; se pregunta pieza por pieza cuáles regresan.
 */
export function stockEffect(from: OrderStatus, to: OrderStatus): 'issue' | 'return' | 'ask' | null {
  // Solo una terminada se puede cancelar con piezas fuera (la entregada está cerrada).
  if (to === 'cancelled') return from === 'finished' ? 'ask' : null
  if (isIssued(to) && !isIssued(from)) return 'issue'
  if (isIssued(from) && !isIssued(to)) return 'return'
  return null
}

/**
 * Cambio de estado. `from` es el estado que veía quien lo pide: si la orden ya
 * cambió (otra persona la movió), la API rechaza el cambio en lugar de aplicarlo
 * sobre un estado distinto.
 */
export const changeOrderStatusSchema = z
  .object({
    from: orderStatusSchema,
    to: orderStatusSchema,
    reason: optionalText(500),
    /** Solo al cancelar una terminada: partidas cuyas piezas regresan al almacén (las demás se quedan como salida). */
    returnItemIds: z.array(z.uuid()).max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.reason && statusChangeNeedsReason(v.from, v.to)) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Escribe el motivo' })
    }
    if (!v.returnItemIds && stockEffect(v.from, v.to) === 'ask') {
      ctx.addIssue({ code: 'custom', path: ['returnItemIds'], message: 'Indica qué piezas regresan al almacén' })
    }
  })
export type ChangeOrderStatusFormValues = z.input<typeof changeOrderStatusSchema>
export type ChangeOrderStatusInput = z.output<typeof changeOrderStatusSchema>

import { z } from 'zod'
import { optionalText } from './fields.ts'
import { formatInvoiceNumber, type OrderInvoice } from './invoices.ts'
import { formatMoney, toHundredths } from './money.ts'
import {
  CLOSED_ORDER_STATUSES,
  isQuoteEditable,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  orderStatusSchema,
  STOCK_ISSUED_STATUSES,
} from './orders.ts'
import { can } from './permissions.ts'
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
    return to && can(role, 'orders.reopen') ? [{ to, kind: 'reopen', reasonRequired: true }] : []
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

/** Lo que hay que saber de la orden para decir si algo impide moverla. */
export type StatusFacts = {
  diagnosis: string | null
  /** Lo que pidió el mecánico (o un paquete) y el mostrador no ha elegido ni quitado. */
  pendingDrafts: string[]
  /** Refacciones que todavía no están en el taller. */
  missingParts: string[]
  /** El tiempo se quedó corriendo desde otro día. */
  timerStale: boolean
  /** Lo que debe el cliente. */
  balance: string
  /** Su factura vigente o en proceso. */
  invoice: OrderInvoice | null
}
export type StatusBlocker = { code: 'invoice' | 'diagnosis' | 'drafts' | 'timer' | 'parts' | 'balance'; message: string }

/**
 * Qué impide un cambio que el rol sí puede hacer; null si nada. Lo usan la API
 * para rechazarlo y las pantallas para avisar antes.
 */
export function statusBlocker(
  { from, to }: { from: OrderStatus; to: OrderStatus },
  role: Role,
  facts: StatusFacts,
): StatusBlocker | null {
  const mechanic = role === 'mechanic'
  // La factura ampara lo que lleva la orden: primero se cancela.
  if (facts.invoice && !isIssued(to)) {
    return { code: 'invoice', message: `Ya tiene la factura ${formatInvoiceNumber(facts.invoice.number)}: primero hay que cancelarla.` }
  }
  if (mechanic && to === 'quote' && !facts.diagnosis) {
    return { code: 'diagnosis', message: 'Escribe y guarda el diagnóstico o la revisión para mandarla a cotizar.' }
  }
  if (mechanic && from === 'in_progress' && facts.timerStale) {
    return { code: 'timer', message: 'El tiempo se quedó corriendo desde otro día: pausa el trabajo e indica a qué hora paraste.' }
  }
  // Después la cotización se bloquea y las refacciones salen del almacén.
  if (isQuoteEditable(from) && isIssued(to) && facts.pendingDrafts.length) {
    return {
      code: 'drafts',
      message: mechanic
        ? 'Falta que el mostrador confirme lo que se le va a poner.'
        : `Antes de terminar, falta elegir o quitar: ${facts.pendingDrafts.join(', ')}`,
    }
  }
  // El mostrador sí puede terminarla con piezas pendientes: solo se le avisa.
  if (mechanic && to === 'finished' && facts.missingParts.length) {
    return { code: 'parts', message: `Para terminar falta que llegue: ${facts.missingParts.join(', ')}.` }
  }
  if (to === 'delivered' && toHundredths(facts.balance) > 0 && !can(role, 'orders.deliverWithBalance')) {
    return {
      code: 'balance',
      message: `Falta cobrar ${formatMoney(facts.balance)}: cóbralo o pide al Administrador que la entregue a crédito`,
    }
  }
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

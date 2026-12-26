import { z } from 'zod'
import type { Order, OrderStatus } from './orders.ts'

/*
 * Bandeja de Pendientes del mostrador: órdenes que esperan que alguien haga
 * algo. Se deduce de la orden, sin guardar una lista aparte.
 */

export const PENDING_KINDS = ['unassigned', 'to_quote', 'awaiting_approval', 'to_deliver'] as const
export type PendingKind = (typeof PENDING_KINDS)[number]

export const PENDING_KIND_LABELS: Record<PendingKind, string> = {
  unassigned: 'Sin mecánico',
  to_quote: 'Por cotizar',
  awaiting_approval: 'Esperando autorización del cliente',
  to_deliver: 'Listas para entregar',
}

/** Estados en que la orden espera el trabajo del mecánico. */
const MECHANIC_WORK_STATUSES: readonly OrderStatus[] = ['reception', 'diagnosis', 'approved', 'in_progress']

/** Lista en la que está la orden; null si no espera nada del mostrador. */
export function pendingKind(order: Pick<Order, 'status' | 'quoteSentAt' | 'mechanic'>): PendingKind | null {
  if (order.status === 'quote') return order.quoteSentAt ? 'awaiting_approval' : 'to_quote'
  if (order.status === 'finished') return 'to_deliver'
  // Nadie la va a diagnosticar ni a trabajar hasta que se le asigne mecánico.
  return !order.mechanic && MECHANIC_WORK_STATUSES.includes(order.status) ? 'unassigned' : null
}

/** Desde cuándo espera en su lista. */
export const pendingSince = (order: Pick<Order, 'quoteSentAt' | 'statusChangedAt'>) =>
  order.quoteSentAt ?? order.statusChangedAt

/** true = la cotización ya se le envió al cliente. */
export const quoteSentSchema = z.object({ sent: z.boolean() })
/** true = "Lo tomo yo"; false = soltarla. */
export const takeOrderSchema = z.object({ take: z.boolean() })

import { z } from 'zod'
import { optionalText } from './fields.ts'
import { decimalSchema, fromHundredths, toHundredths } from './money.ts'
import { type OrderStatus, STOCK_ISSUED_STATUSES } from './orders.ts'
import { type PaymentMethod, paymentMethodSchema, PAYMENT_METHODS } from './suppliers.ts'
import type { Role } from './users.ts'

/*
 * Cobros a clientes (módulo `payments`). Todo cobro es de una orden: un anticipo
 * es un cobro hecho antes de terminarla. Si lo cobrado pasa del total (bajó la
 * cotización o se canceló la orden), el excedente se devuelve con una devolución.
 * Un cobro no se edita: el Administrador lo cancela (con motivo) y se captura otro.
 */

/** Cobran y devuelven: el mostrador completo (Recepción recibe anticipos). */
export const COLLECT_ROLES: readonly Role[] = ['admin', 'reception', 'cashier']
export const canCollect = (role: Role) => COLLECT_ROLES.includes(role)
/** Solo el Administrador cancela un cobro o una devolución. */
export const canCancelCustomerPayments = (role: Role) => role === 'admin'
/** Solo el Administrador entrega una orden con saldo pendiente (a crédito), con motivo. */
export const canDeliverWithBalance = (role: Role) => role === 'admin'

export const CUSTOMER_PAYMENT_KINDS = ['payment', 'refund'] as const
export const customerPaymentKindSchema = z.enum(CUSTOMER_PAYMENT_KINDS)
export type CustomerPaymentKind = z.infer<typeof customerPaymentKindSchema>
export const CUSTOMER_PAYMENT_KIND_LABELS: Record<CustomerPaymentKind, string> = { payment: 'Cobro', refund: 'Devolución' }

/**
 * Hasta que la orden se termina, un cobro es anticipo y puede pasar del total
 * de la cotización (todavía puede crecer). Terminada o entregada, no pasa del saldo.
 */
export const isAdvanceStatus = (status: OrderStatus) => status !== 'cancelled' && !STOCK_ISSUED_STATUSES.includes(status)

/** Lo que se debe de la orden: total (0 si está cancelada) − cobros + devoluciones. */
export const orderBalanceSchema = z.object({
  /** Total de la cotización con IVA. */
  total: z.string(),
  /** Lo que se cobra: el total, o 0 si la orden está cancelada. */
  billed: z.string(),
  /** Cobros vigentes. */
  paid: z.string(),
  /** Devoluciones vigentes. */
  refunded: z.string(),
  /** Positivo: lo que debe el cliente; negativo: lo que se le debe devolver. */
  balance: z.string(),
})
export type OrderBalance = z.infer<typeof orderBalanceSchema>

export function orderBalance(
  order: { status: OrderStatus; total: string },
  sums: { paid: string; refunded: string },
): OrderBalance {
  const billed = order.status === 'cancelled' ? 0 : toHundredths(order.total)
  const net = toHundredths(sums.paid) - toHundredths(sums.refunded)
  return {
    total: order.total,
    billed: fromHundredths(billed),
    paid: sums.paid,
    refunded: sums.refunded,
    balance: fromHundredths(billed - net),
  }
}

export const customerPaymentInputSchema = z.object({
  kind: customerPaymentKindSchema,
  paidOn: z.iso.date('Fecha inválida'),
  method: paymentMethodSchema,
  amount: decimalSchema({ required: 'Escribe el importe', invalid: 'Importe inválido', max: 10_000_000, allowZero: false }),
  /** Folio de transferencia, últimos dígitos de la tarjeta… */
  reference: optionalText(60),
  notes: optionalText(500),
})
export type CustomerPaymentFormValues = z.input<typeof customerPaymentInputSchema>
export type CustomerPaymentInput = z.output<typeof customerPaymentInputSchema>

export const cancelCustomerPaymentSchema = z.object({
  reason: z.string().trim().min(1, 'Escribe el motivo de la cancelación').max(300, 'Máximo 300 caracteres'),
})

export const customerPaymentSchema = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  orderNumber: z.number().int(),
  customer: z.object({ id: z.uuid(), name: z.string() }),
  kind: customerPaymentKindSchema,
  paidOn: z.string(),
  method: paymentMethodSchema,
  amount: z.string(),
  reference: z.string().nullable(),
  notes: z.string().nullable(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
  cancelled: z.boolean(),
  cancelReason: z.string().nullable(),
  cancelledAt: z.coerce.date().nullable(),
})
export type CustomerPayment = z.infer<typeof customerPaymentSchema>

/** Cobros de una orden y su saldo. */
export const orderPaymentsSchema = z.object({
  summary: orderBalanceSchema,
  payments: customerPaymentSchema.array(),
})
export type OrderPayments = z.infer<typeof orderPaymentsSchema>

// ── Cobros del día ──────────────────────────────────────────────────────────

/** Rango de fechas (por fecha de cobro); vacío = hoy. Máximo un año. */
export const searchCollectionsSchema = z
  .object({
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'La fecha inicial es posterior a la final', path: ['to'] })
export type SearchCollectionsInput = z.output<typeof searchCollectionsSchema>

export const methodTotalsSchema = z.object({
  method: paymentMethodSchema,
  collected: z.string(),
  refunded: z.string(),
  /** Cobrado − devuelto: lo que debe haber en caja o en el banco. */
  net: z.string(),
})
export type MethodTotals = z.infer<typeof methodTotalsSchema>

export const collectionsSchema = z.object({
  from: z.string(),
  to: z.string(),
  /** Incluye los cancelados (marcados), que no cuentan en los totales. */
  payments: customerPaymentSchema.array(),
  byMethod: methodTotalsSchema.array(),
  total: methodTotalsSchema.omit({ method: true }),
})
export type Collections = z.infer<typeof collectionsSchema>

/** Totales por forma de pago (todas, aunque vayan en cero) y el gran total, sin los cancelados. */
export function summarizeCollections(payments: Pick<CustomerPayment, 'kind' | 'method' | 'amount' | 'cancelled'>[]) {
  const sums = new Map<PaymentMethod, { collected: number; refunded: number }>(
    PAYMENT_METHODS.map((m) => [m, { collected: 0, refunded: 0 }]),
  )
  for (const p of payments) {
    if (p.cancelled) continue
    const s = sums.get(p.method)!
    if (p.kind === 'payment') s.collected += toHundredths(p.amount)
    else s.refunded += toHundredths(p.amount)
  }
  const line = (s: { collected: number; refunded: number }) => ({
    collected: fromHundredths(s.collected),
    refunded: fromHundredths(s.refunded),
    net: fromHundredths(s.collected - s.refunded),
  })
  const all = [...sums.values()].reduce((a, s) => ({ collected: a.collected + s.collected, refunded: a.refunded + s.refunded }), {
    collected: 0,
    refunded: 0,
  })
  return { byMethod: [...sums].map(([method, s]) => ({ method, ...line(s) })), total: line(all) }
}

/**
 * Cambio que se le da al cliente en efectivo: recibido − importe. Vacío si lo
 * recibido no es un importe válido; negativo si no alcanza.
 */
export function cashChange(received: string, amount: string): string | null {
  const clean = (v: string) => v.replace(/[\s$,]/g, '')
  const r = clean(received)
  const a = clean(amount)
  if (!/^\d+(\.\d{1,2})?$/.test(r) || !/^\d+(\.\d{1,2})?$/.test(a)) return null
  return fromHundredths(toHundredths(r) - toHundredths(a))
}

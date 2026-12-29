import { z } from 'zod'
import { type OrderInvoice, type PaymentForm } from './invoices.ts'
import { fromHundredths, toHundredths } from './money.ts'
import type { OrderStatus } from './orders.ts'

/*
 * Qué comprobante lleva cada venta (experimento, 2026-12-29). La regla del taller:
 * - quien pide factura la recibe, pague como pague;
 * - lo demás va a público en general si entró por terminal o a una cuenta fiscal;
 * - y el resto queda con nota de venta.
 * El grupo no se guarda: se calcula de la orden, sus cobros y su factura.
 */

// ── Formas de pago del cliente ───────────────────────────────────────────────

/** `card` son los cobros anteriores a separar crédito y débito: ya no se elige. */
export const CUSTOMER_PAYMENT_METHODS = ['cash', 'credit_card', 'debit_card', 'transfer', 'check', 'card'] as const
export const customerPaymentMethodSchema = z.enum(CUSTOMER_PAYMENT_METHODS)
export type CustomerPaymentMethod = z.infer<typeof customerPaymentMethodSchema>
export const CUSTOMER_PAYMENT_METHOD_LABELS: Record<CustomerPaymentMethod, string> = {
  cash: 'Efectivo',
  credit_card: 'Tarjeta de crédito',
  debit_card: 'Tarjeta de débito',
  transfer: 'Transferencia',
  check: 'Cheque',
  card: 'Tarjeta',
}
/** Las que se pueden elegir al cobrar. */
export const COLLECT_METHODS = ['cash', 'credit_card', 'debit_card', 'transfer', 'check'] as const satisfies readonly CustomerPaymentMethod[]
export const collectMethodSchema = z.enum(COLLECT_METHODS, { error: 'Elige la forma de pago' })

/** Forma de pago del SAT; de una "Tarjeta" de antes no se sabe si fue de crédito o débito. */
export const SAT_FORM_OF_METHOD: Record<CustomerPaymentMethod, PaymentForm | null> = {
  cash: '01',
  check: '02',
  transfer: '03',
  credit_card: '04',
  debit_card: '28',
  card: null,
}

/** El dinero cae en una cuenta de banco: hay que decir en cuál. */
export const usesBankAccount = (method: CustomerPaymentMethod) => method === 'transfer' || method === 'check'

/**
 * Si el cobro entró por terminal o a una cuenta fiscal. Sin cuenta registrada se
 * toma como fiscal: ante la duda, se factura.
 */
export function isFiscalPayment(method: CustomerPaymentMethod, account: { fiscal: boolean } | null): boolean {
  if (method === 'cash') return false
  return usesBankAccount(method) ? (account?.fiscal ?? true) : true
}

// ── Cuentas de banco ─────────────────────────────────────────────────────────

export const bankAccountInputSchema = z.object({
  name: z.string().trim().min(1, 'Escribe el nombre de la cuenta').max(60, 'Máximo 60 caracteres'),
  /** Está a nombre de quien factura. */
  fiscal: z.boolean(),
  active: z.boolean(),
})
export type BankAccountInput = z.output<typeof bankAccountInputSchema>
export const bankAccountSchema = bankAccountInputSchema.extend({ id: z.uuid() })
export type BankAccount = z.infer<typeof bankAccountSchema>

// ── Nota de venta ────────────────────────────────────────────────────────────

/** 12 → "NV-000012" */
export const formatSaleNoteNumber = (n: number) => `NV-${String(n).padStart(6, '0')}`

/** La nota se hace de una orden con el trabajo terminado. */
export const canHaveSaleNote = (order: { status: OrderStatus; total: string }) =>
  isSold(order.status) && toHundredths(order.total) > 0

// ── Grupo de cada venta ──────────────────────────────────────────────────────

/**
 * - `invoiced`: ya tiene factura.
 * - `to_invoice`: la pidió y falta hacerla.
 * - `public`: va en la factura a público en general.
 * - `note`: solo nota de venta.
 * - `unpaid`: no pidió factura y todavía debe; se decide cuando termine de pagar.
 */
export const SALE_GROUPS = ['invoiced', 'to_invoice', 'public', 'note', 'unpaid'] as const
export const saleGroupSchema = z.enum(SALE_GROUPS)
export type SaleGroup = z.infer<typeof saleGroupSchema>

const isSold = (status: OrderStatus) => status === 'finished' || status === 'delivered'

/** Null mientras no sea una venta: sin terminar, cancelada o en cero. */
export function saleGroup(
  order: { status: OrderStatus; total: string; wantsInvoice: boolean | null; invoice: Pick<OrderInvoice, 'status'> | null },
  /** Cobrado, devuelto y cuánto de eso (ya sin devoluciones) fue por terminal o cuenta fiscal. */
  sums: { paid: string; refunded: string; fiscal: string },
): SaleGroup | null {
  if (!isSold(order.status) || toHundredths(order.total) <= 0) return null
  if (order.invoice) return 'invoiced'
  if (order.wantsInvoice) return 'to_invoice'
  if (toHundredths(sums.paid) - toHundredths(sums.refunded) < toHundredths(order.total)) return 'unpaid'
  // Con una parte basta: la venta completa se factura.
  return toHundredths(sums.fiscal) > 0 ? 'public' : 'note'
}

/** Respuesta a "¿Quiere factura?". */
export const invoiceChoiceSchema = z.object({ wantsInvoice: z.boolean({ error: 'Elige si quiere factura' }) })

/** AAAA-MM */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido')
export const searchSalesSchema = z.object({ month: monthSchema })

/** Primer y último día de un mes AAAA-MM. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return { from: `${month}-01`, to: `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` }
}

/** Suma de los totales de unas ventas. */
export const sumTotals = (rows: { total: string }[]) => fromHundredths(rows.reduce((s, r) => s + toHundredths(r.total), 0))

/** Un abono a una factura "paga después" necesita su complemento de pago ante el SAT. */
export const needsPaymentComplement = (
  payment: { kind: 'payment' | 'refund'; cancelled: boolean; createdAt: Date },
  invoices: { status: string; paymentMethod: string; stampedAt: Date | null }[],
) =>
  payment.kind === 'payment' &&
  !payment.cancelled &&
  invoices.some((i) => i.status === 'valid' && i.paymentMethod === 'PPD' && !!i.stampedAt && payment.createdAt > i.stampedAt)

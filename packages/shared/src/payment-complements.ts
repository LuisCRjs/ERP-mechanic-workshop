import { z } from 'zod'
import { CANCEL_MOTIVES, type InvoicePaymentMethod, type InvoiceStatus, invoiceSchema, invoiceStatusSchema, LIVE_INVOICE_STATUSES, PAYMENT_FORMS } from './invoices.ts'
import { fromHundredths, toHundredths } from './money.ts'

/*
 * Complementos de pago (CFDI de tipo P, módulo `invoices`). Una factura "paga
 * después" (PPD) lleva uno por cada cobro de su orden: dice cuánto entró y cuánto
 * falta. No se editan: el Administrador los cancela, del más nuevo al más viejo.
 */

/** Serie de los complementos de pago del taller. */
export const COMPLEMENT_SERIES = 'CP'
/** 12 → "CP-000012" */
export const formatComplementNumber = (n: number) => `${COMPLEMENT_SERIES}-${String(n).padStart(6, '0')}`

export const isLiveInvoice = (status: InvoiceStatus) => (LIVE_INVOICE_STATUSES as readonly InvoiceStatus[]).includes(status)

export const paymentComplementSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  status: invoiceStatusSchema,
  invoiceId: z.uuid(),
  invoiceNumber: z.number().int(),
  orderId: z.uuid(),
  orderNumber: z.number().int(),
  paymentId: z.uuid(),
  receiver: z.object({ rfc: z.string(), legalName: z.string() }),
  paidOn: z.string(),
  paymentForm: z.enum(PAYMENT_FORMS),
  amount: z.string(),
  /** Qué número de pago es de esa factura. */
  installment: z.number().int(),
  /** Lo que se debía de la factura antes de este pago. */
  previousBalance: z.string(),
  uuid: z.string().nullable(),
  test: z.boolean(),
  error: z.string().nullable(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
  stampedAt: z.coerce.date().nullable(),
  cancelMotive: z.enum(CANCEL_MOTIVES).nullable(),
  cancelledAt: z.coerce.date().nullable(),
})
export type PaymentComplement = z.infer<typeof paymentComplementSchema>

/** Facturas y complementos de una orden, lo más reciente primero. `ready`: ya está conectado quien timbra. */
export const orderInvoicesSchema = z.object({ ready: z.boolean(), invoices: invoiceSchema.array(), complements: paymentComplementSchema.array() })
export type OrderInvoices = z.infer<typeof orderInvoicesSchema>

/** Con qué pagó; solo hace falta decirlo si el cobro no lo dice (una "Tarjeta" de antes). */
export const complementInputSchema = z.object({
  paymentForm: z
    .enum(PAYMENT_FORMS)
    .exclude(['99'])
    .nullish()
    .transform((v) => v ?? null),
})
export type ComplementInput = z.output<typeof complementInputSchema>

type ComplementPayment = { id: string; orderId: string; kind: 'payment' | 'refund'; cancelled: boolean; amount: string }
type ComplementInvoice = { id: string; orderId: string; status: InvoiceStatus; paymentMethod: InvoicePaymentMethod; total: string }
type ComplementOfInvoice = Pick<PaymentComplement, 'invoiceId' | 'paymentId' | 'status' | 'amount'>

export type NextComplement = {
  invoiceId: string
  installment: number
  previousBalance: string
  /** Lo que abona a la factura: de un anticipo que pasó del total, solo lo que se debía. */
  amount: string
  /** Lo que queda por pagar de la factura. */
  remaining: string
}

/**
 * El complemento que le falta a un cobro; null si no lleva o ya lo tiene. También
 * lo llevan los anticipos: la factura salió por el total de la orden.
 */
export function nextComplement(
  payment: ComplementPayment,
  invoices: ComplementInvoice[],
  complements: ComplementOfInvoice[],
): NextComplement | null {
  if (payment.kind !== 'payment' || payment.cancelled) return null
  const invoice = invoices.find((i) => i.orderId === payment.orderId && i.status === 'valid' && i.paymentMethod === 'PPD')
  if (!invoice) return null
  const live = complements.filter((c) => c.invoiceId === invoice.id && isLiveInvoice(c.status))
  if (live.some((c) => c.paymentId === payment.id)) return null
  const balance = toHundredths(invoice.total) - live.reduce((s, c) => s + toHundredths(c.amount), 0)
  if (balance <= 0) return null
  const amount = Math.min(balance, toHundredths(payment.amount))
  return {
    invoiceId: invoice.id,
    installment: live.length + 1,
    previousBalance: fromHundredths(balance),
    amount: fromHundredths(amount),
    remaining: fromHundredths(balance - amount),
  }
}

/** Último día para hacerlo: el 5 del mes que sigue al pago (regla 2.7.1.32 del SAT). */
export function complementDueOn(paidOn: string): string {
  const [y, m] = paidOn.split('-').map(Number) as [number, number]
  return m === 12 ? `${y + 1}-01-05` : `${y}-${String(m + 1).padStart(2, '0')}-05`
}

/** Mandar por correo una factura o un complemento. */
export const emailDocumentSchema = z.object({
  to: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Escribe el correo')
    .pipe(z.email('Correo inválido')),
})
export type EmailDocumentInput = z.output<typeof emailDocumentSchema>

/** Cobro que todavía no tiene su complemento. */
export const missingComplementSchema = z.object({
  paymentId: z.uuid(),
  orderId: z.uuid(),
  orderNumber: z.number().int(),
  invoiceNumber: z.number().int(),
  legalName: z.string(),
  paidOn: z.string(),
  dueOn: z.string(),
  amount: z.string(),
})
export type MissingComplement = z.infer<typeof missingComplementSchema>

/** Los que faltan (de cualquier mes, primero el que vence antes) y los hechos en el mes. */
export const complementListSchema = z.object({ missing: missingComplementSchema.array(), items: paymentComplementSchema.array() })
export type ComplementList = z.infer<typeof complementListSchema>

import { z } from 'zod'
import { formatMoney, fromHundredths, toHundredths } from './money.ts'
import { GENERIC_RFC } from './customer-import.ts'
import { cfdiUseSchema, fiscalNameSchema, isCompanyRfc, postalCodeSchema, taxRegimeSchema, usesFor, regimesFor } from './tax.ts'
import { itemAmounts, type OrderDiscountInput, type OrderItemInput } from './quotes.ts'
import type { PaymentMethod } from './suppliers.ts'

/*
 * Facturas a clientes (CFDI 4.0 de ingreso, módulo `invoices`). Cada una sale de
 * una orden terminada o entregada; timbra el proveedor (Facturapi). No se editan:
 * el Administrador las cancela ante el SAT y se hace otra.
 */

/** Serie de las facturas del taller. */
export const INVOICE_SERIES = 'FAC'
/** 12 → "FAC-000012" */
export const formatInvoiceNumber = (n: number) => `${INVOICE_SERIES}-${String(n).padStart(6, '0')}`
/** "FAC-000012", "fac12" o "12" → 12. Si no parece folio, null. */
export function parseInvoiceNumber(text: string): number | null {
  const m = /^(?:fac-?)?0*(\d{1,9})$/i.exec(text.trim())
  return m ? Number(m[1]) : null
}

/**
 * - `pending`: se mandó a timbrar y no se sabe todavía si quedó.
 * - `failed`: el SAT o el proveedor la rechazó; se corrige y se reintenta con el mismo folio.
 * - `cancel_pending`: se pidió cancelar y el cliente tiene que aceptarlo.
 */
export const INVOICE_STATUSES = ['pending', 'failed', 'valid', 'cancel_pending', 'cancelled'] as const
export const invoiceStatusSchema = z.enum(INVOICE_STATUSES)
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  pending: 'En proceso',
  failed: 'No se pudo facturar',
  valid: 'Vigente',
  cancel_pending: 'Cancelación en espera',
  cancelled: 'Cancelada',
}
/** Existe (o puede existir) ante el SAT: mientras tanto la orden no se cambia ni se factura otra vez. */
export const LIVE_INVOICE_STATUSES = ['pending', 'valid', 'cancel_pending'] as const satisfies readonly InvoiceStatus[]

/** Lo que la orden dice de su factura. */
export const orderInvoiceSchema = z.object({ id: z.uuid(), number: z.number().int(), status: invoiceStatusSchema })
export type OrderInvoice = z.infer<typeof orderInvoiceSchema>

// ── Pago ─────────────────────────────────────────────────────────────────────

/** Método de pago del SAT. */
export const INVOICE_PAYMENT_METHODS = ['PUE', 'PPD'] as const
export const invoicePaymentMethodSchema = z.enum(INVOICE_PAYMENT_METHODS)
export type InvoicePaymentMethod = z.infer<typeof invoicePaymentMethodSchema>
export const INVOICE_PAYMENT_METHOD_LABELS: Record<InvoicePaymentMethod, string> = {
  PUE: 'Ya pagó o paga este mes',
  PPD: 'Paga después o en partes',
}

/** Forma de pago del SAT (las que usa un taller). */
export const PAYMENT_FORMS = ['01', '02', '03', '04', '28', '99'] as const
export type PaymentForm = (typeof PAYMENT_FORMS)[number]
export const PAYMENT_FORM_LABELS: Record<PaymentForm, string> = {
  '01': 'Efectivo',
  '02': 'Cheque nominativo',
  '03': 'Transferencia electrónica de fondos',
  '04': 'Tarjeta de crédito',
  '28': 'Tarjeta de débito',
  '99': 'Por definir',
}

/** Una tarjeta puede ser de crédito o débito: hay que elegir. */
const FORM_OF_METHOD: Record<PaymentMethod, PaymentForm | null> = { cash: '01', check: '02', transfer: '03', card: null }

/** Cómo pagó: la forma con la que se cobró más. Null si no hay cobros o si fue con tarjeta. */
export function suggestedPaymentForm(
  payments: { kind: 'payment' | 'refund'; method: PaymentMethod; amount: string; cancelled: boolean }[],
): PaymentForm | null {
  const sums = new Map<PaymentMethod, number>()
  for (const p of payments) {
    if (p.cancelled) continue
    const sign = p.kind === 'refund' ? -1 : 1
    sums.set(p.method, (sums.get(p.method) ?? 0) + sign * toHundredths(p.amount))
  }
  const [top] = [...sums].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  return top ? FORM_OF_METHOD[top[0]] : null
}

// ── A quién se le factura ────────────────────────────────────────────────────

/** RFC obligatorio (en el cliente es opcional). */
const receiverRfcSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/, 'RFC inválido')

export const invoiceReceiverSchema = z
  .object({
    rfc: receiverRfcSchema,
    legalName: fiscalNameSchema,
    taxRegime: taxRegimeSchema,
    postalCode: postalCodeSchema,
    cfdiUse: cfdiUseSchema,
  })
  .superRefine((r, ctx) => {
    if (!regimesFor(r.rfc).includes(r.taxRegime)) {
      const who = isCompanyRfc(r.rfc) ? 'una empresa' : 'una persona'
      ctx.addIssue({ code: 'custom', path: ['taxRegime'], message: `Ese régimen no es de ${who}` })
    } else if (!usesFor(r.taxRegime).includes(r.cfdiUse)) {
      ctx.addIssue({ code: 'custom', path: ['cfdiUse'], message: 'Con ese régimen no se puede usar' })
    }
    if (r.rfc === GENERIC_RFC && r.legalName === 'PUBLICO EN GENERAL') {
      ctx.addIssue({ code: 'custom', path: ['legalName'], message: 'Escribe el nombre del cliente' })
    }
  })
export type InvoiceReceiver = z.output<typeof invoiceReceiverSchema>

/** Lo que pide el SAT cuando el cliente no da su RFC: el código postal es el del taller. */
export const genericReceiver = (name: string, workshopPostalCode: string | null) => ({
  rfc: GENERIC_RFC,
  legalName: name.toUpperCase(),
  taxRegime: '616' as const,
  postalCode: workshopPostalCode ?? '',
  cfdiUse: 'S01' as const,
})

export const invoiceInputSchema = z
  .object({
    receiver: invoiceReceiverSchema,
    paymentMethod: invoicePaymentMethodSchema,
    paymentForm: z.enum(PAYMENT_FORMS, { error: 'Elige cómo pagó' }),
    /** Clave del SAT de cada renglón que se factura. */
    items: z
      .object({
        itemId: z.uuid(),
        satProductKey: z.string().trim().regex(/^\d{8}$/, 'La clave SAT lleva 8 dígitos'),
      })
      .array()
      .max(500),
  })
  .superRefine((v, ctx) => {
    if (v.paymentMethod === 'PUE' && v.paymentForm === '99') {
      ctx.addIssue({ code: 'custom', path: ['paymentForm'], message: 'Elige cómo pagó' })
    }
    // Todavía no se sabe con qué va a pagar.
    if (v.paymentMethod === 'PPD' && v.paymentForm !== '99') {
      ctx.addIssue({ code: 'custom', path: ['paymentForm'], message: 'Si paga después, va “Por definir”' })
    }
  })
export type InvoiceFormValues = z.input<typeof invoiceInputSchema>
export type InvoiceInput = z.output<typeof invoiceInputSchema>

// ── Renglones ────────────────────────────────────────────────────────────────

export type InvoiceAmounts = {
  /** Cantidad × precio, sin IVA. */
  amount: string
  /** Descuento del renglón más su parte del descuento general. */
  discount: string
}

/**
 * Importes de cada renglón de la factura. El CFDI no tiene descuento general: se
 * reparte entre los renglones según su importe, al centavo. Lo que queda en cero
 * (de cortesía o con 100% de descuento) no se factura y va como null.
 */
export function invoiceAmounts(
  items: Pick<OrderItemInput, 'quantity' | 'unitPrice' | 'discountPercent'>[],
  discount: OrderDiscountInput,
  /** Descuento general ya en pesos (`QuoteTotals.orderDiscount`). */
  orderDiscount: string,
): (InvoiceAmounts | null)[] {
  const lines = items.map((i) => {
    const { amount, netAmount } = itemAmounts(i)
    return { amount: toHundredths(amount), net: toHundredths(netAmount) }
  })
  const base = lines.reduce((s, l) => s + l.net, 0)
  const global = discount.type === 'none' ? 0 : toHundredths(orderDiscount)
  // Parte entera de cada uno; los centavos que faltan van a los que más perdieron al redondear.
  const shares = lines.map((l) => (base ? Math.floor((l.net * global) / base) : 0))
  let left = global - shares.reduce((s, n) => s + n, 0)
  const byRemainder = lines
    .map((l, i) => ({ i, rest: base ? (l.net * global) % base : 0 }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
  for (const { i } of byRemainder) {
    if (left <= 0) break
    if (shares[i]! < lines[i]!.net) {
      shares[i]!++
      left--
    }
  }
  return lines.map((l, i) => {
    const net = l.net - shares[i]!
    return net > 0 ? { amount: fromHundredths(l.amount), discount: fromHundredths(l.amount - net) } : null
  })
}

/**
 * El IVA se redondea por renglón en la factura y una sola vez en la orden: puede
 * haber centavos de diferencia, nunca más de medio centavo por renglón (y uno del total).
 */
export const invoiceTotalTolerance = (lines: number) => 1 + Math.ceil(lines / 2)

// ── Antes de facturar ────────────────────────────────────────────────────────

/** Lo que se propone al abrir "Facturar": renglones con la clave del SAT que ya se conoce. */
export const invoiceDraftSchema = z.object({
  items: z
    .object({
      itemId: z.uuid(),
      description: z.string(),
      total: z.string(),
      /** Del catálogo, de su categoría o la de mano de obra; null = hay que elegirla. */
      satProductKey: z.string().nullable(),
    })
    .array(),
})
export type InvoiceDraft = z.infer<typeof invoiceDraftSchema>

/** "Servicios de mantenimiento y reparación": la mano de obra sin clave propia. */
export const LABOR_SAT_PRODUCT_KEY = '78181500'

export const satProductSchema = z.object({ key: z.string(), description: z.string() })
export type SatProduct = z.infer<typeof satProductSchema>
export const searchSatProductsSchema = z.object({ q: z.string().trim().min(3, 'Escribe al menos 3 letras').max(100) })

// ── Facturas ─────────────────────────────────────────────────────────────────

/** Motivos del SAT que no necesitan una factura que la sustituya. */
export const CANCEL_MOTIVES = ['02', '03'] as const
export type CancelMotive = (typeof CANCEL_MOTIVES)[number]
export const CANCEL_MOTIVE_LABELS: Record<CancelMotive, string> = {
  '02': 'Tiene un error',
  '03': 'No se hizo la venta',
}
export const cancelInvoiceSchema = z.object({ motive: z.enum(CANCEL_MOTIVES, { error: 'Elige el motivo' }) })
export type CancelInvoiceInput = z.output<typeof cancelInvoiceSchema>

export const invoiceSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  status: invoiceStatusSchema,
  orderId: z.uuid(),
  orderNumber: z.number().int(),
  customerId: z.uuid(),
  receiver: z.object({ rfc: z.string(), legalName: z.string() }),
  paymentMethod: invoicePaymentMethodSchema,
  paymentForm: z.enum(PAYMENT_FORMS),
  total: z.string(),
  /** Folio fiscal; null si no se ha timbrado. */
  uuid: z.string().nullable(),
  /** Hecha con la clave de pruebas: no vale ante el SAT. */
  test: z.boolean(),
  /** Por qué no se pudo facturar. */
  error: z.string().nullable(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
  stampedAt: z.coerce.date().nullable(),
  cancelMotive: z.enum(CANCEL_MOTIVES).nullable(),
  cancelledAt: z.coerce.date().nullable(),
})
export type Invoice = z.infer<typeof invoiceSchema>

/** Facturas de una orden, la más reciente primero. `ready`: ya está conectado quien timbra. */
export const orderInvoicesSchema = z.object({ ready: z.boolean(), invoices: invoiceSchema.array() })
export type OrderInvoices = z.infer<typeof orderInvoicesSchema>

export const INVOICES_PER_PAGE = 20
export const searchInvoicesSchema = z.object({
  /** AAAA-MM */
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
  /** Folio, RFC, razón social o folio fiscal. */
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
})
export type SearchInvoicesInput = z.infer<typeof searchInvoicesSchema>
export const invoiceListSchema = z.object({
  items: invoiceSchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
  /** Suma de las vigentes (sin canceladas ni de prueba). */
  amount: z.string(),
})
export type InvoiceList = z.infer<typeof invoiceListSchema>

/** Por qué no se puede facturar la orden; null si sí. */
export function invoiceBlocker(order: { status: string; total: string; invoice: OrderInvoice | null }): string | null {
  if (order.invoice) return `Ya tiene la factura ${formatInvoiceNumber(order.invoice.number)}`
  if (order.status === 'cancelled') return 'La orden está cancelada'
  if (order.status !== 'finished' && order.status !== 'delivered') return 'Se puede facturar cuando la orden esté terminada'
  if (toHundredths(order.total) <= 0) return `No hay nada que facturar: el total es ${formatMoney(order.total)}`
  return null
}

import { z } from 'zod'
import { phoneSchema, rfcSchema } from './customers.ts'
import { optional, optionalText, queryBool } from './fields.ts'
import { fromHundredths, moneySchema, toHundredths } from './money.ts'
import { IVA_RATE_PERCENT } from './quotes.ts'
import type { Role } from './users.ts'

/*
 * Proveedores y cuentas por pagar (módulo `suppliers`). Las compras son las
 * entradas de inventario: una entrada a crédito queda como factura por pagar
 * hasta que los pagos la cubren.
 */

/** Ven y capturan proveedores (y eligen proveedor en las entradas). */
export const SUPPLIER_ROLES: readonly Role[] = ['admin', 'reception', 'cashier']
export const canUseSuppliers = (role: Role) => SUPPLIER_ROLES.includes(role)
/** Registran pagos a proveedores. */
export const PAYMENT_ROLES: readonly Role[] = ['admin', 'cashier']
export const canPaySuppliers = (role: Role) => PAYMENT_ROLES.includes(role)
/** Solo el Administrador cancela un pago. */
export const canCancelSupplierPayments = (role: Role) => role === 'admin'
/** Las notas de crédito las registran y aplican quienes pagan; cancelarlas, solo el Administrador. */
export const canCancelCreditNotes = (role: Role) => role === 'admin'

/** Nombre del proveedor genérico para compras sueltas, de contado. */
export const COUNTER_SUPPLIER_NAME = 'Mostrador'

const daysSchema = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === 'string' ? v.trim() : String(v)))
  .transform((v) => (v === '' ? '0' : v))
  .pipe(z.string().regex(/^\d{1,3}$/, 'Días inválidos (0 a 365)'))
  .transform(Number)
  .pipe(z.number().int().max(365, 'Días inválidos (0 a 365)'))

export const supplierInputSchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  /** Razón social para las facturas, si es distinta del nombre. */
  legalName: optionalText(200),
  rfc: rfcSchema,
  phone: optional(z.string()).pipe(z.union([z.null(), phoneSchema])),
  email: optional(
    z
      .string()
      .toLowerCase()
      .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido'),
  ),
  contactName: optionalText(100),
  /** 0 = de contado. Con días, sus entradas se proponen a crédito. */
  creditDays: daysSchema,
  notes: optionalText(1000),
  active: z.boolean(),
})
export type SupplierFormValues = z.input<typeof supplierInputSchema>
export type SupplierInput = z.output<typeof supplierInputSchema>

export const SUPPLIERS_PER_PAGE = 20

export const searchSuppliersSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  /** Por omisión solo activos; `false` = solo inactivos. */
  active: queryBool,
  /** Solo los que tienen saldo por pagar. */
  withBalance: queryBool,
})
export type SearchSuppliersInput = z.output<typeof searchSuppliersSchema>

/** Lo que se le debe al proveedor: total y la parte vencida. */
export const supplierBalanceSchema = z.object({ balance: z.string(), overdue: z.string() })

export const supplierSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  legalName: z.string().nullable(),
  rfc: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  contactName: z.string().nullable(),
  creditDays: z.number().int(),
  notes: z.string().nullable(),
  active: z.boolean(),
  /** El proveedor genérico "Mostrador". */
  isCounter: z.boolean(),
  /** Vacío para quien no ve costos. */
  balance: z.string().nullable(),
  overdue: z.string().nullable(),
  /** Saldo a favor del taller: lo que queda de sus notas de crédito sin abonar. */
  credit: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Supplier = z.infer<typeof supplierSchema>

export const supplierListSchema = z.object({
  items: supplierSchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type SupplierList = z.infer<typeof supplierListSchema>

// ── Cuentas por pagar ───────────────────────────────────────────────────────

export const PAYMENT_TERMS = ['cash', 'credit'] as const
export const paymentTermsSchema = z.enum(PAYMENT_TERMS)
export type PaymentTerms = z.infer<typeof paymentTermsSchema>
export const PAYMENT_TERMS_LABELS: Record<PaymentTerms, string> = { cash: 'Contado', credit: 'Crédito' }

/** Total a pagar de una compra: el de la factura si se capturó; si no, subtotal + IVA. */
export function purchaseTotal(subtotal: string, invoiceTotal: string | null): string {
  if (invoiceTotal !== null) return invoiceTotal
  const s = toHundredths(subtotal)
  return fromHundredths(s + Math.round((s * IVA_RATE_PERCENT) / 100))
}

/** "2026-12-15" + 30 días → "2027-01-14" */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Lo que se le puede deber a un proveedor: una entrada (compra) o un gasto, a crédito. */
export const PAYABLE_KINDS = ['receipt', 'expense'] as const
export const payableKindSchema = z.enum(PAYABLE_KINDS)
export type PayableKind = z.infer<typeof payableKindSchema>

export const payableSchema = z.object({
  kind: payableKindSchema,
  documentId: z.uuid(),
  documentNumber: z.number().int(),
  supplier: z.object({ id: z.uuid(), name: z.string() }),
  supplierInvoice: z.string().nullable(),
  /** Fecha de la entrada o del gasto. */
  date: z.string(),
  dueOn: z.string(),
  total: z.string(),
  paid: z.string(),
  /** Lo que restan las notas de crédito abonadas. */
  credited: z.string(),
  /** total − pagado − notas de crédito. */
  balance: z.string(),
  overdue: z.boolean(),
})
export type Payable = z.infer<typeof payableSchema>

export const searchPayablesSchema = z.object({
  supplierId: z.uuid().optional().catch(undefined),
  /** Por omisión solo las que tienen saldo; `false` = todas. */
  open: queryBool,
})
export type SearchPayablesInput = z.output<typeof searchPayablesSchema>

export const PAYMENT_METHODS = ['transfer', 'cash', 'check', 'card'] as const
export const paymentMethodSchema = z.enum(PAYMENT_METHODS, { error: 'Elige la forma de pago' })
export type PaymentMethod = z.infer<typeof paymentMethodSchema>
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  transfer: 'Transferencia',
  cash: 'Efectivo',
  check: 'Cheque',
  card: 'Tarjeta',
}

/** Pago a un proveedor, repartido entre sus facturas. El importe es la suma del reparto. */
export const supplierPaymentInputSchema = z.object({
  supplierId: z.uuid('Elige el proveedor'),
  paidOn: z.iso.date('Fecha inválida'),
  method: paymentMethodSchema,
  reference: optionalText(60),
  notes: optionalText(500),
  /** Un renglón por factura; vacío o 0 = no se abona a esa (se ignora). */
  allocations: z
    .object({
      kind: payableKindSchema,
      documentId: z.uuid(),
      amount: z
        .union([z.string(), z.number()])
        .transform((v) => (typeof v === 'string' && v.trim() === '' ? '0' : v))
        .pipe(moneySchema('Escribe el importe')),
    })
    .array()
    .max(200)
    .refine((a) => a.some((x) => toHundredths(x.amount) > 0), 'Indica cuánto se abona al menos a una factura'),
})
export type SupplierPaymentFormValues = z.input<typeof supplierPaymentInputSchema>
export type SupplierPaymentInput = z.output<typeof supplierPaymentInputSchema>

export const cancelSupplierPaymentSchema = z.object({
  reason: z.string().trim().min(1, 'Escribe el motivo de la cancelación').max(300, 'Máximo 300 caracteres'),
})

export const supplierPaymentSchema = z.object({
  id: z.uuid(),
  supplierId: z.uuid(),
  paidOn: z.string(),
  method: paymentMethodSchema,
  reference: z.string().nullable(),
  notes: z.string().nullable(),
  amount: z.string(),
  allocations: z.object({ kind: payableKindSchema, documentId: z.uuid(), documentNumber: z.number().int(), amount: z.string() }).array(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
  cancelled: z.boolean(),
  cancelReason: z.string().nullable(),
  cancelledAt: z.coerce.date().nullable(),
})
export type SupplierPayment = z.infer<typeof supplierPaymentSchema>

// ── Costo por proveedor ─────────────────────────────────────────────────────

/** Proveedor que vende la refacción: su clave, el último costo y si es el preferido. */
export const partSupplierSchema = z.object({
  supplier: z.object({ id: z.uuid(), name: z.string() }),
  supplierCode: z.string().nullable(),
  /** Vacío si nunca se le ha comprado (o para quien no ve costos). */
  lastCost: z.string().nullable(),
  lastReceivedOn: z.string().nullable(),
  preferred: z.boolean(),
})
export type PartSupplier = z.infer<typeof partSupplierSchema>

export const partSupplierInputSchema = z.object({
  supplierId: z.uuid('Elige el proveedor'),
  supplierCode: optionalText(60),
  preferred: z.boolean(),
})
export type PartSupplierFormValues = z.input<typeof partSupplierInputSchema>
export type PartSupplierInput = z.output<typeof partSupplierInputSchema>

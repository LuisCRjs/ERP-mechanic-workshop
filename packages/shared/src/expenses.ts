import { z } from 'zod'
import type { Role } from './users.ts'
import { optionalText } from './fields.ts'
import { fromHundredths, moneySchema, toHundredths } from './money.ts'
import { IVA_RATE_PERCENT } from './quotes.ts'
import { type PayableKind, paymentTermsSchema } from './suppliers.ts'
import { cfdiUuidSchema, formatReceiptNumber } from './inventory.ts'

/*
 * Gastos (módulo `expenses`): lo que el taller paga y se consume (combustible,
 * comida, servicios que le cobran, herramienta para el taller…). A diferencia
 * de una entrada, no suma existencias. A crédito queda como factura por pagar.
 */

export const EXPENSE_CATEGORIES = [
  'fuel',
  'food',
  'outsourced_services',
  'tools',
  'shop_maintenance',
  'rent',
  'utilities',
  'supplies',
  'shipping',
  'other',
] as const
export const expenseCategorySchema = z.enum(EXPENSE_CATEGORIES, { error: 'Elige la categoría' })
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  fuel: 'Combustible',
  food: 'Alimentos',
  outsourced_services: 'Servicios externos',
  tools: 'Herramienta y equipo',
  shop_maintenance: 'Mantenimiento del taller',
  rent: 'Renta',
  utilities: 'Luz, agua, teléfono e internet',
  supplies: 'Papelería y limpieza',
  shipping: 'Fletes y mensajería',
  other: 'Otros',
}

/** Folio del gasto: `GA-000123`. */
export const formatExpenseNumber = (n: number) => `GA-${String(n).padStart(6, '0')}`
/** "GA-123", "ga000123" o "123" → 123. */
export function parseExpenseNumber(text: string): number | null {
  const m = /^(?:GA-?)?0*(\d{1,9})$/i.exec(text.trim())
  return m ? Number(m[1]) : null
}

export const expenseLineInputSchema = z.object({
  description: z.string().trim().min(1, 'Escribe el concepto').max(300, 'Máximo 300 caracteres'),
  /** Importe sin IVA. */
  amount: moneySchema('Escribe el importe'),
})
export type ExpenseLineInput = z.output<typeof expenseLineInputSchema>

/** IVA propuesto: 16% del subtotal. Se puede corregir (combustible con IEPS, conceptos exentos). */
export function expenseTax(subtotal: string) {
  const s = toHundredths(subtotal)
  return fromHundredths(Math.round((s * IVA_RATE_PERCENT) / 100))
}

export const expenseInputSchema = z
  .object({
    supplierId: z.uuid('Elige el proveedor'),
    spentOn: z.iso.date('Fecha inválida'),
    category: expenseCategorySchema,
    supplierInvoice: optionalText(60),
    paymentTerms: paymentTermsSchema,
    dueOn: z.iso.date('Fecha inválida').nullable(),
    /** IVA del gasto; el total es subtotal (suma de conceptos) + IVA. */
    tax: moneySchema('Escribe el IVA (0 si no lleva)'),
    cfdiUuid: cfdiUuidSchema.nullable().optional(),
    notes: optionalText(500),
    lines: expenseLineInputSchema.array().min(1, 'Agrega al menos un concepto').max(100, 'Máximo 100 conceptos'),
  })
  .superRefine((v, ctx) => {
    if (v.paymentTerms === 'credit' && !v.dueOn) {
      ctx.addIssue({ code: 'custom', path: ['dueOn'], message: 'Escribe la fecha de vencimiento' })
    }
    if (v.dueOn && v.dueOn < v.spentOn) {
      ctx.addIssue({ code: 'custom', path: ['dueOn'], message: 'Vence antes de la fecha del gasto' })
    }
    if (v.lines.every((l) => toHundredths(l.amount) === 0) && toHundredths(v.tax) === 0) {
      ctx.addIssue({ code: 'custom', path: ['lines'], message: 'El gasto no puede ser de $0' })
    }
  })
  .transform((v) => (v.paymentTerms === 'cash' ? { ...v, dueOn: null } : v))
export type ExpenseFormValues = z.input<typeof expenseInputSchema>
export type ExpenseInput = z.output<typeof expenseInputSchema>

export const cancelExpenseSchema = z.object({
  reason: z.string().trim().min(1, 'Escribe el motivo de la cancelación').max(300, 'Máximo 300 caracteres'),
})

export const expenseSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  supplier: z.object({ id: z.uuid(), name: z.string() }),
  spentOn: z.string(),
  category: expenseCategorySchema,
  /** Primer concepto (y cuántos más), para la lista. */
  description: z.string(),
  supplierInvoice: z.string().nullable(),
  paymentTerms: paymentTermsSchema,
  dueOn: z.string().nullable(),
  total: z.string(),
  cancelled: z.boolean(),
})
export type ExpenseSummary = z.infer<typeof expenseSummarySchema>

export const expenseSchema = expenseSummarySchema.extend({
  cfdiUuid: z.string().nullable(),
  notes: z.string().nullable(),
  lines: z.object({ description: z.string(), amount: z.string() }).array(),
  subtotal: z.string(),
  tax: z.string(),
  /** A crédito: lo abonado en pagos vigentes. */
  paid: z.string(),
  cancelReason: z.string().nullable(),
  cancelledAt: z.coerce.date().nullable(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
})
export type Expense = z.infer<typeof expenseSchema>

export const EXPENSES_PER_PAGE = 20

export const searchExpensesSchema = z.object({
  /** AAAA-MM; vacío = todos. */
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional()
    .catch(undefined),
  category: expenseCategorySchema.optional().catch(undefined),
  supplierId: z.uuid().optional().catch(undefined),
  /** Folio (GA-123), factura del proveedor o concepto. */
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
})
export type SearchExpensesInput = z.output<typeof searchExpensesSchema>

export const expenseListSchema = z.object({
  items: expenseSummarySchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
  /** Totales de lo filtrado (sin cancelados), por categoría. */
  summary: z.object({
    total: z.string(),
    byCategory: z.object({ category: expenseCategorySchema, total: z.string(), count: z.number().int() }).array(),
  }),
})
export type ExpenseList = z.infer<typeof expenseListSchema>

/** Folio de lo que se debe: `EN-000045` (entrada) o `GA-000123` (gasto). */
export const formatPayableNumber = (kind: PayableKind, n: number) => (kind === 'expense' ? formatExpenseNumber(n) : formatReceiptNumber(n))

/** Registran y consultan gastos: mostrador (admin, recepción, caja). */
export const EXPENSE_ROLES: readonly Role[] = ['admin', 'reception', 'cashier']
export const canUseExpenses = (role: Role) => EXPENSE_ROLES.includes(role)
/** Solo el Administrador cancela un gasto. */
export const canCancelExpenses = (role: Role) => role === 'admin'

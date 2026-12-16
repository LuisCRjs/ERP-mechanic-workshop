import { PAYMENT_METHODS } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { check, date, index, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { expenses } from './expenses.ts'
import { stockReceipts } from './inventory.ts'
import { suppliers } from './suppliers.ts'
import { users } from './users.ts'
import { workshops } from './workshops.ts'

/*
 * Cuentas por pagar (módulo `suppliers`). Lo que se debe sale de las entradas a
 * crédito aplicadas (módulo `inventory`) y de los gastos a crédito (módulo
 * `expenses`); aquí solo se guardan los pagos y a qué facturas se abonaron. Un pago no se edita: se cancela (con motivo) y se captura otro.
 */
export const supplierPayments = pgTable(
  'supplier_payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    paidOn: date().notNull(),
    method: text({ enum: PAYMENT_METHODS }).notNull(),
    /** Folio de transferencia, número de cheque… */
    reference: text(),
    notes: text(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    cancelledById: uuid().references(() => users.id),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
  },
  (t) => [
    index().on(t.workshopId, t.supplierId, t.paidOn),
    check('supplier_payments_amount_positive', sql`${t.amount} > 0`),
    check('supplier_payments_cancel_fields', sql`(${t.cancelledAt} IS NULL) = (${t.cancelReason} IS NULL)`),
  ],
)

export type SupplierPaymentRow = typeof supplierPayments.$inferSelect

/** Cuánto de cada pago se abonó a cada factura: una entrada o un gasto (uno de los dos). */
export const supplierPaymentAllocations = pgTable(
  'supplier_payment_allocations',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    paymentId: uuid()
      .notNull()
      .references(() => supplierPayments.id, { onDelete: 'cascade' }),
    receiptId: uuid().references(() => stockReceipts.id),
    expenseId: uuid().references(() => expenses.id),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
  },
  (t) => [
    uniqueIndex().on(t.paymentId, t.receiptId),
    uniqueIndex().on(t.paymentId, t.expenseId),
    index().on(t.receiptId),
    index().on(t.expenseId),
    check('supplier_payment_allocations_amount_positive', sql`${t.amount} > 0`),
    check('supplier_payment_allocations_one_document', sql`num_nonnulls(${t.receiptId}, ${t.expenseId}) = 1`),
  ],
)

export type SupplierPaymentAllocationRow = typeof supplierPaymentAllocations.$inferSelect

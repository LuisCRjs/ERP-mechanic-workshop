import { EXPENSE_CATEGORIES, PAYMENT_TERMS } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { check, date, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { suppliers } from './suppliers.ts'
import { users } from './users.ts'
import { workshops } from './workshops.ts'

/*
 * Gastos (módulo `expenses`): lo que se paga y se consume, sin pasar por el
 * almacén. Un gasto no se borra: se cancela (solo Administrador, con motivo).
 * A crédito es una factura por pagar (pagos en `payables.ts`).
 */

/** Último folio de gasto (`GA-000123`) por taller. */
export const expenseSequences = pgTable('expense_sequences', {
  workshopId: uuid()
    .primaryKey()
    .references(() => workshops.id),
  lastNumber: integer().notNull().default(0),
})

export const expenses = pgTable(
  'expenses',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    number: integer().notNull(),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    spentOn: date().notNull(),
    category: text({ enum: EXPENSE_CATEGORIES }).notNull(),
    supplierInvoice: text(),
    paymentTerms: text({ enum: PAYMENT_TERMS }).notNull().default('cash'),
    /** Solo a crédito. */
    dueOn: date(),
    /** Suma de los conceptos, sin IVA. */
    subtotal: numeric({ precision: 12, scale: 2 }).notNull(),
    tax: numeric({ precision: 12, scale: 2 }).notNull(),
    total: numeric({ precision: 12, scale: 2 }).notNull(),
    /** Folio fiscal si se capturó desde la factura: evita registrar dos veces el mismo gasto. */
    cfdiUuid: text(),
    notes: text(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    cancelledById: uuid().references(() => users.id),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('expenses_workshop_id_number_unique').on(t.workshopId, t.number),
    index().on(t.workshopId, t.spentOn),
    index().on(t.workshopId, t.supplierId),
    uniqueIndex('expenses_workshop_id_cfdi_uuid_unique')
      .on(t.workshopId, t.cfdiUuid)
      .where(sql`${t.cfdiUuid} is not null and ${t.cancelledAt} is null`),
    check('expenses_due_on', sql`(${t.paymentTerms} = 'credit') = (${t.dueOn} IS NOT NULL)`),
    check('expenses_total', sql`${t.total} = ${t.subtotal} + ${t.tax} AND ${t.total} > 0`),
    check('expenses_cancel_fields', sql`(${t.cancelledAt} IS NULL) = (${t.cancelReason} IS NULL)`),
  ],
)

export type ExpenseRow = typeof expenses.$inferSelect

export const expenseLines = pgTable(
  'expense_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    expenseId: uuid()
      .notNull()
      .references(() => expenses.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    description: text().notNull(),
    /** Sin IVA. */
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
  },
  (t) => [index().on(t.expenseId, t.position), check('expense_lines_amount_not_negative', sql`${t.amount} >= 0`)],
)

export type ExpenseLineRow = typeof expenseLines.$inferSelect

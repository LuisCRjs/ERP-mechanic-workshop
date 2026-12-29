import { CUSTOMER_PAYMENT_KINDS, CUSTOMER_PAYMENT_METHODS } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { boolean, check, date, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { customers } from './customers.ts'
import { serviceOrders } from './orders.ts'
import { users } from './users.ts'
import { workshops } from './workshops.ts'

/** Cuentas de banco donde caen transferencias y cheques. */
export const bankAccounts = pgTable(
  'bank_accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    /** Está a nombre de quien factura: lo que entra ahí se factura. */
    fiscal: boolean().notNull(),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('bank_accounts_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`)],
)

/*
 * Cobros a clientes (módulo `payments`): cobros (anticipos incluidos) y
 * devoluciones, siempre de una orden. Lo que se debe sale del total de la orden
 * (módulo `orders`) menos los cobros vigentes más las devoluciones vigentes.
 * No se editan: se cancelan (con motivo) y se captura otro.
 */
export const customerPayments = pgTable(
  'customer_payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id),
    /** Cliente de la orden al momento del cobro (para listar sin consultar la orden). */
    customerId: uuid()
      .notNull()
      .references(() => customers.id),
    kind: text({ enum: CUSTOMER_PAYMENT_KINDS }).notNull(),
    paidOn: date().notNull(),
    method: text({ enum: CUSTOMER_PAYMENT_METHODS }).notNull(),
    accountId: uuid().references(() => bankAccounts.id),
    /** Entró por terminal o a una cuenta fiscal, según la cuenta al momento del cobro. */
    fiscal: boolean().notNull().default(true),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    reference: text(),
    notes: text(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    cancelledById: uuid().references(() => users.id),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
  },
  (t) => [
    index().on(t.workshopId, t.orderId),
    index().on(t.workshopId, t.paidOn),
    check('customer_payments_amount_positive', sql`${t.amount} > 0`),
    check('customer_payments_cancel_fields', sql`(${t.cancelledAt} IS NULL) = (${t.cancelReason} IS NULL)`),
  ],
)

export type CustomerPaymentRow = typeof customerPayments.$inferSelect

export type BankAccountRow = typeof bankAccounts.$inferSelect

/** Último folio de nota de venta (`NV-000123`) por taller. */
export const saleNoteSequences = pgTable('sale_note_sequences', {
  workshopId: uuid()
    .primaryKey()
    .references(() => workshops.id),
  lastNumber: integer().notNull().default(0),
})

/** Nota de venta de una orden: solo guarda su folio; el PDF sale de la orden y sus cobros. */
export const saleNotes = pgTable(
  'sale_notes',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    number: integer().notNull(),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('sale_notes_workshop_id_number_unique').on(t.workshopId, t.number),
    uniqueIndex('sale_notes_order_id_unique').on(t.orderId),
  ],
)

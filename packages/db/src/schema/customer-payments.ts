import { CUSTOMER_PAYMENT_KINDS, PAYMENT_METHODS } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { check, date, index, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { customers } from './customers.ts'
import { serviceOrders } from './orders.ts'
import { users } from './users.ts'
import { workshops } from './workshops.ts'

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
    method: text({ enum: PAYMENT_METHODS }).notNull(),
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

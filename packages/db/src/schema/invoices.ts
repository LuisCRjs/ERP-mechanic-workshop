import { CANCEL_MOTIVES, INVOICE_PAYMENT_METHODS, INVOICE_STATUSES, type InvoiceReceiver, PAYMENT_FORMS } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { customers } from './customers.ts'
import { serviceOrders } from './orders.ts'
import { users } from './users.ts'
import { workshops } from './workshops.ts'

/*
 * Facturas a clientes (módulo `invoices`). El CFDI lo timbra el proveedor; aquí
 * se guarda su XML, que es el documento fiscal, y con él se arma el PDF.
 */

/** Último folio de factura (`FAC-000123`) por taller. */
export const invoiceSequences = pgTable('invoice_sequences', {
  workshopId: uuid()
    .primaryKey()
    .references(() => workshops.id),
  lastNumber: integer().notNull().default(0),
})

export const invoices = pgTable(
  'invoices',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    number: integer().notNull(),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id),
    customerId: uuid()
      .notNull()
      .references(() => customers.id),
    status: text({ enum: INVOICE_STATUSES }).notNull(),
    /** Datos fiscales del cliente al facturar. */
    receiver: jsonb().$type<InvoiceReceiver>().notNull(),
    paymentMethod: text({ enum: INVOICE_PAYMENT_METHODS }).notNull(),
    paymentForm: text({ enum: PAYMENT_FORMS }).notNull(),
    /** El de la orden al mandarla; ya timbrada, el del CFDI. */
    total: numeric({ precision: 12, scale: 2 }).notNull(),
    /** Id en el proveedor. Se guarda antes de timbrar: con él se averigua si quedó tras un corte. */
    providerId: text(),
    /** Hecha con la clave de pruebas: no vale ante el SAT. */
    test: boolean().notNull().default(false),
    /** Folio fiscal. */
    uuid: text(),
    xml: text(),
    error: text(),
    /** Último intento de timbrarla. */
    attemptedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    stampedAt: timestamp({ withTimezone: true }),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    cancelMotive: text({ enum: CANCEL_MOTIVES }),
    cancelledById: uuid().references(() => users.id),
    cancelledAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('invoices_workshop_id_number_unique').on(t.workshopId, t.number),
    // Una sola factura por orden, salvo las canceladas: dos personas no pueden facturarla a la vez.
    uniqueIndex('invoices_order_id_active_unique').on(t.orderId).where(sql`${t.status} <> 'cancelled'`),
    index().on(t.workshopId, t.createdAt),
    check('invoices_stamped', sql`${t.status} NOT IN ('valid', 'cancel_pending', 'cancelled') OR (${t.uuid} IS NOT NULL AND ${t.stampedAt} IS NOT NULL)`),
  ],
)

export type InvoiceRow = typeof invoices.$inferSelect

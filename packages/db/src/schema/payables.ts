import { CREDIT_NOTE_LINE_KINDS, PAYMENT_METHODS } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { check, date, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { expenses } from './expenses.ts'
import { parts, stockReceipts } from './inventory.ts'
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

/*
 * Notas de crédito del proveedor (CFDI tipo E): restan lo que se le debe. Se
 * abonan a sus facturas (entradas o gastos a crédito); lo que no se abona queda
 * a favor y se aplica después. Un concepto puede ser devolución de una pieza de
 * una entrada (sale del almacén, módulo `inventory`) o descuento/bonificación
 * (solo dinero). No se editan: se cancelan (solo Administrador, con motivo).
 */

/** Último folio de nota de crédito (`NC-000012`) por taller. */
export const creditNoteSequences = pgTable('credit_note_sequences', {
  workshopId: uuid()
    .primaryKey()
    .references(() => workshops.id),
  lastNumber: integer().notNull().default(0),
})

export const supplierCreditNotes = pgTable(
  'supplier_credit_notes',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    number: integer().notNull(),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    issuedOn: date().notNull(),
    /** Serie y folio de la nota del proveedor. */
    supplierInvoice: text(),
    /** Folio fiscal: evita registrar dos veces la misma nota. */
    cfdiUuid: text(),
    /** Suma de los conceptos, sin IVA. */
    subtotal: numeric({ precision: 12, scale: 2 }).notNull(),
    tax: numeric({ precision: 12, scale: 2 }).notNull(),
    total: numeric({ precision: 12, scale: 2 }).notNull(),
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
    uniqueIndex('supplier_credit_notes_workshop_id_number_unique').on(t.workshopId, t.number),
    index().on(t.workshopId, t.supplierId),
    uniqueIndex('supplier_credit_notes_workshop_id_cfdi_uuid_unique')
      .on(t.workshopId, t.cfdiUuid)
      .where(sql`${t.cfdiUuid} is not null and ${t.cancelledAt} is null`),
    check('supplier_credit_notes_total', sql`${t.total} = ${t.subtotal} + ${t.tax} AND ${t.total} > 0`),
    check('supplier_credit_notes_cancel_fields', sql`(${t.cancelledAt} IS NULL) = (${t.cancelReason} IS NULL)`),
  ],
)

export type SupplierCreditNoteRow = typeof supplierCreditNotes.$inferSelect

/** Conceptos de la nota: devolución (refacción, entrada y cantidad) o descuento. */
export const supplierCreditNoteLines = pgTable(
  'supplier_credit_note_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    creditNoteId: uuid()
      .notNull()
      .references(() => supplierCreditNotes.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    kind: text({ enum: CREDIT_NOTE_LINE_KINDS }).notNull(),
    description: text().notNull(),
    /** Sin IVA. */
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    partId: uuid().references(() => parts.id),
    receiptId: uuid().references(() => stockReceipts.id),
    quantity: numeric({ precision: 12, scale: 3 }),
  },
  (t) => [
    index().on(t.creditNoteId, t.position),
    check('supplier_credit_note_lines_amount_not_negative', sql`${t.amount} >= 0`),
    check(
      'supplier_credit_note_lines_kind_fields',
      sql`(${t.kind} = 'return') = (${t.partId} IS NOT NULL AND ${t.receiptId} IS NOT NULL AND ${t.quantity} > 0)
        AND (${t.kind} = 'return' OR (${t.partId} IS NULL AND ${t.receiptId} IS NULL AND ${t.quantity} IS NULL))`,
    ),
  ],
)

export type SupplierCreditNoteLineRow = typeof supplierCreditNoteLines.$inferSelect

/**
 * Cuánto de cada nota se abonó a cada factura (una entrada o un gasto). Se
 * agregan al registrar la nota o al aplicar después su saldo a favor; al
 * cancelar la nota dejan de contar.
 */
export const supplierCreditAllocations = pgTable(
  'supplier_credit_allocations',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    creditNoteId: uuid()
      .notNull()
      .references(() => supplierCreditNotes.id, { onDelete: 'cascade' }),
    receiptId: uuid().references(() => stockReceipts.id),
    expenseId: uuid().references(() => expenses.id),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.creditNoteId),
    index().on(t.receiptId),
    index().on(t.expenseId),
    check('supplier_credit_allocations_amount_positive', sql`${t.amount} > 0`),
    check('supplier_credit_allocations_one_document', sql`num_nonnulls(${t.receiptId}, ${t.expenseId}) = 1`),
  ],
)

export type SupplierCreditAllocationRow = typeof supplierCreditAllocations.$inferSelect

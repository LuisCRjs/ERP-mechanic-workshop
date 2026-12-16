import { sql } from 'drizzle-orm'
import { boolean, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { workshops } from './workshops.ts'

/*
 * Proveedores. Pertenecen al módulo `suppliers` (con los pagos de
 * `payables.ts`); las entradas de inventario los referencian.
 */
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    /** Razón social, si es distinta del nombre comercial. */
    legalName: text(),
    rfc: text(),
    phone: text(),
    email: text(),
    contactName: text(),
    /** 0 = de contado. */
    creditDays: integer().notNull().default(0),
    notes: text(),
    active: boolean().notNull().default(true),
    /** Proveedor genérico "Mostrador" para compras sueltas: uno por taller. */
    isCounter: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('suppliers_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`),
    uniqueIndex('suppliers_workshop_id_rfc_unique').on(t.workshopId, t.rfc).where(sql`${t.rfc} is not null`),
    uniqueIndex('suppliers_workshop_id_counter_unique').on(t.workshopId).where(sql`${t.isCounter}`),
    index().on(t.workshopId, t.active),
  ],
)

export type SupplierRow = typeof suppliers.$inferSelect

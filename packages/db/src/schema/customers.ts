import { index, pgTable, text, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { workshops } from './workshops.ts'

/** Clientes del taller. Pertenece al módulo `clientes`. */
export const customers = pgTable(
  'customers',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    /** Nombre de la persona o razón social. */
    name: text().notNull(),
    /** Solo dígitos (y `+` inicial si es internacional). */
    phone: text().notNull(),
    email: text(),
    rfc: text(),
    address: text(),
    notes: text(),
    ...timestamps,
  },
  (t) => [index().on(t.workshopId, t.name), index().on(t.workshopId, t.phone)],
)

export type CustomerRow = typeof customers.$inferSelect

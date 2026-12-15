import { index, pgTable, text, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { priceLists } from './inventory.ts'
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
    /** Lista de precios del cliente; vacío = la lista por defecto del taller. */
    priceListId: uuid().references(() => priceLists.id),
    ...timestamps,
  },
  (t) => [index().on(t.workshopId, t.name), index().on(t.workshopId, t.phone)],
)

export type CustomerRow = typeof customers.$inferSelect

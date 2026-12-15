import { index, pgTable, text, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { talleres } from './talleres.ts'

/** Clientes del taller. Pertenece al módulo `clientes`. */
export const clientes = pgTable(
  'clientes',
  {
    id: uuid().primaryKey().defaultRandom(),
    tallerId: uuid()
      .notNull()
      .references(() => talleres.id),
    /** Nombre de la persona o razón social. */
    nombre: text().notNull(),
    /** Solo dígitos (y `+` inicial si es internacional). */
    telefono: text().notNull(),
    email: text(),
    rfc: text(),
    direccion: text(),
    notas: text(),
    ...timestamps,
  },
  (t) => [index().on(t.tallerId, t.nombre), index().on(t.tallerId, t.telefono)],
)

export type FilaCliente = typeof clientes.$inferSelect

import { pgTable, text, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'

/**
 * Tenant raíz. Todas las tablas de negocio llevan `taller_id` con FK a esta tabla.
 * Ejemplo para tablas futuras:
 *   tallerId: uuid().notNull().references(() => talleres.id)
 */
export const workshops = pgTable('workshops', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  ...timestamps,
})

export type Workshop = typeof workshops.$inferSelect
export type NewWorkshop = typeof workshops.$inferInsert

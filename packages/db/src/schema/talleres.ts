import { pgTable, text, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'

/**
 * Tenant raíz. Todas las tablas de negocio llevan `taller_id` con FK a esta tabla.
 * Ejemplo para tablas futuras:
 *   tallerId: uuid().notNull().references(() => talleres.id)
 */
export const talleres = pgTable('talleres', {
  id: uuid().primaryKey().defaultRandom(),
  nombre: text().notNull(),
  ...timestamps,
})

export type Taller = typeof talleres.$inferSelect
export type NuevoTaller = typeof talleres.$inferInsert

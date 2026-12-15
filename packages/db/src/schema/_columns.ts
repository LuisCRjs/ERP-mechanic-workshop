import { timestamp } from 'drizzle-orm/pg-core'

/** Columnas de auditoría temporal comunes a todas las tablas. */
export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}

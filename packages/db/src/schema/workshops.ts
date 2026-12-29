import { TAX_REGIMES } from '@erp/shared'
import { customType, integer, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })

/**
 * Tenant raíz. Todas las tablas de negocio llevan `workshop_id` con FK a esta tabla.
 * Pertenece al módulo `workshops`: datos que salen en la cotización y valores por defecto.
 */
export const workshops = pgTable('workshops', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  address: text(),
  phone: text(),
  /** A donde contestan los clientes los correos que manda el taller. */
  email: text(),
  rfc: text(),
  /** Nombre y régimen como están en la constancia del SAT. */
  legalName: text(),
  taxRegime: text({ enum: TAX_REGIMES }),
  postalCode: text(),
  /** Tarifa por hora de mano de obra, sin IVA. */
  laborRate: numeric({ precision: 12, scale: 2 }).notNull().default('0'),
  quoteValidityDays: integer().notNull().default(15),
  quoteTerms: text(),
  /** Logo (PNG o JPEG, máx. 1 MB). En la base para que entre en los respaldos; pasará a S3 si crece. */
  logo: bytea(),
  logoMimeType: text(),
  logoUpdatedAt: timestamp({ withTimezone: true }),
  /** Color de marca (`#rrggbb`) con que se pinta la app y la cotización; null = gris por defecto. */
  brandColor: text(),
  ...timestamps,
})

export type WorkshopRow = typeof workshops.$inferSelect
export type NewWorkshop = typeof workshops.$inferInsert

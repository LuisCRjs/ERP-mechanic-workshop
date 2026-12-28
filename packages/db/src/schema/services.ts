import { LABOR_MODES, type ServicePackage } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { boolean, check, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { workshops } from './workshops.ts'

/*
 * Catálogo de servicios (mano de obra). Pertenece al módulo `services`.
 * Precio único (sin listas): a precio fijo o por horas × tarifa del taller.
 */

export const serviceCategories = pgTable(
  'service_categories',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    /** ClaveProdServ del SAT que se copia al servicio al crearlo. */
    satProductKey: text(),
    ...timestamps,
  },
  (t) => [uniqueIndex('service_categories_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`)],
)

/** Último folio de servicio (`S-0001`) por taller. */
export const serviceSequences = pgTable('service_sequences', {
  workshopId: uuid()
    .primaryKey()
    .references(() => workshops.id),
  lastNumber: integer().notNull().default(0),
})

export const services = pgTable(
  'services',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    code: text().notNull(),
    name: text().notNull(),
    categoryId: uuid().references(() => serviceCategories.id),
    laborMode: text({ enum: LABOR_MODES }).notNull(),
    /** Precio fijo, sin IVA (solo `fixed`). */
    price: numeric({ precision: 12, scale: 2 }),
    /** Horas estándar (solo `hourly`); se cobran × la tarifa del taller. */
    hours: numeric({ precision: 6, scale: 2 }),
    satProductKey: text(),
    satUnitKey: text().notNull().default('E48'),
    active: boolean().notNull().default(true),
    notes: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('services_workshop_id_code_unique').on(t.workshopId, t.code),
    check(
      'services_labor_mode_fields',
      sql`(${t.laborMode} = 'fixed' AND ${t.price} IS NOT NULL) OR (${t.laborMode} = 'hourly' AND ${t.hours} IS NOT NULL)`,
    ),
  ],
)

export type ServiceRow = typeof services.$inferSelect

/** Paquetes de servicio: su lista genérica se lee y se guarda completa. */
export const servicePackages = pgTable(
  'service_packages',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    items: jsonb().$type<ServicePackage['items']>().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('service_packages_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`)],
)

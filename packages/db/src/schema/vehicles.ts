import { isNotNull } from 'drizzle-orm'
import { index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { customers } from './customers.ts'
import { workshops } from './workshops.ts'

/** Vehículos de los clientes. Pertenece al módulo `vehicles`. */
export const vehicles = pgTable(
  'vehicles',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    /** Dueño actual. Puede cambiar; las órdenes guardarán quién era el cliente en su momento. */
    customerId: uuid()
      .notNull()
      .references(() => customers.id),
    /** Mayúsculas, sin espacios ni guiones. Opcional (auto recién comprado). */
    plates: text(),
    /** Número de serie (17 caracteres), en mayúsculas. */
    vin: text(),
    make: text().notNull(),
    model: text().notNull(),
    year: integer(),
    color: text(),
    /** Motor o versión: "1.6L Advance". */
    engine: text(),
    notes: text(),
    ...timestamps,
  },
  (t) => [
    index().on(t.workshopId, t.customerId),
    uniqueIndex('vehicles_workshop_id_plates_unique').on(t.workshopId, t.plates).where(isNotNull(t.plates)),
    uniqueIndex('vehicles_workshop_id_vin_unique').on(t.workshopId, t.vin).where(isNotNull(t.vin)),
  ],
)

export type VehicleRow = typeof vehicles.$inferSelect

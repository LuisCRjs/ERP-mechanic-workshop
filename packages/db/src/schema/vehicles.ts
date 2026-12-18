import { isNotNull, sql } from 'drizzle-orm'
import { index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { customers } from './customers.ts'
import { workshops } from './workshops.ts'

/** Marcas de vehículo (Nissan, VW…). Crece sola al registrar vehículos. Módulo `vehicles`. */
export const vehicleMakes = pgTable(
  'vehicle_makes',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    name: text().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('vehicle_makes_workshop_id_name_unique').on(t.workshopId, sql`lower(${t.name})`)],
)

/** Modelos de cada marca (Tsuru, Versa…). Crece solo igual que las marcas. */
export const vehicleModels = pgTable(
  'vehicle_models',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    makeId: uuid()
      .notNull()
      .references(() => vehicleMakes.id),
    name: text().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('vehicle_models_make_id_name_unique').on(t.makeId, sql`lower(${t.name})`)],
)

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
    /** Marca y modelo del catálogo; `make`/`model` guardan su nombre para mostrarlo. */
    makeId: uuid()
      .notNull()
      .references(() => vehicleMakes.id),
    modelId: uuid()
      .notNull()
      .references(() => vehicleModels.id),
    make: text().notNull(),
    model: text().notNull(),
    year: integer(),
    /** Número económico de la unidad (flotillas). Opcional. */
    unitNumber: text(),
    color: text(),
    /** Motor o versión: "1.6L Advance". */
    engine: text(),
    notes: text(),
    ...timestamps,
  },
  (t) => [
    index().on(t.workshopId, t.customerId),
    index().on(t.modelId),
    uniqueIndex('vehicles_workshop_id_plates_unique').on(t.workshopId, t.plates).where(isNotNull(t.plates)),
    uniqueIndex('vehicles_workshop_id_vin_unique').on(t.workshopId, t.vin).where(isNotNull(t.vin)),
  ],
)

export type VehicleRow = typeof vehicles.$inferSelect

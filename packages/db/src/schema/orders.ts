import { BELONGINGS, DISCOUNT_TYPES, FUEL_LEVELS, ITEM_KINDS, LABOR_MODES, ORDER_STATUSES } from '@erp/shared'
import { sql } from 'drizzle-orm'
import { index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { customers } from './customers.ts'
import { parts } from './inventory.ts'
import { services } from './services.ts'
import { users } from './users.ts'
import { vehicles } from './vehicles.ts'
import { workshops } from './workshops.ts'

/*
 * Órdenes de servicio. Pertenecen al módulo `orders`.
 */

/** Último folio usado por taller. Se incrementa en la misma transacción que crea la orden: sin huecos. */
export const orderSequences = pgTable('order_sequences', {
  workshopId: uuid()
    .primaryKey()
    .references(() => workshops.id),
  lastNumber: integer().notNull().default(0),
})

export const serviceOrders = pgTable(
  'service_orders',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    /** Folio consecutivo por taller. */
    number: integer().notNull(),
    status: text({ enum: ORDER_STATUSES }).notNull().default('reception'),
    /** Solo en canceladas: estado que tenía al cancelarse, para poder reabrirla. */
    statusBeforeCancel: text({ enum: ORDER_STATUSES }),
    cancelReason: text(),
    /** Cliente al momento de la recepción: si el vehículo cambia de dueño, la orden conserva este. */
    customerId: uuid()
      .notNull()
      .references(() => customers.id),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id),
    mileage: integer().notNull(),
    fuelLevel: text({ enum: FUEL_LEVELS }),
    /** Motivo de la visita. */
    reason: text(),
    belongings: text({ enum: BELONGINGS }).array().notNull().default(sql`'{}'::text[]`),
    otherBelongings: text(),
    damageNotes: text(),
    /** Descuento global de la cotización: null = sin descuento. */
    discountType: text({ enum: DISCOUNT_TYPES }),
    discountValue: numeric({ precision: 12, scale: 2 }).notNull().default('0'),
    /**
     * Total de la cotización con IVA (`computeTotals`). Se recalcula en la misma
     * transacción que cambia partidas o descuento; de aquí salen saldos y cuentas por cobrar.
     */
    total: numeric({ precision: 12, scale: 2 }).notNull().default('0'),
    /** Cuándo se entregó; vacío si no está entregada (al reabrirla se limpia). */
    deliveredAt: timestamp({ withTimezone: true }),
    receivedById: uuid()
      .notNull()
      .references(() => users.id),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('service_orders_workshop_id_number_unique').on(t.workshopId, t.number),
    index().on(t.workshopId, t.vehicleId),
    index().on(t.workshopId, t.customerId),
    // Filtrar por estado y ordenar por folio sin recorrer todas las órdenes del estado.
    index().on(t.workshopId, t.status, t.number),
  ],
)

export type ServiceOrderRow = typeof serviceOrders.$inferSelect

/** Partidas de la orden: refacciones y mano de obra, con el precio del momento. */
export const orderItems = pgTable(
  'order_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id, { onDelete: 'cascade' }),
    /** Orden de aparición en la cotización. */
    position: integer().notNull(),
    kind: text({ enum: ITEM_KINDS }).notNull(),
    /** Refacción del catálogo. Obligatoria en partidas `part` nuevas; las anteriores al slice 7 son texto libre. */
    partId: uuid().references(() => parts.id),
    /** Servicio del catálogo, si la mano de obra se tomó de ahí. */
    serviceId: uuid().references(() => services.id),
    /** Solo mano de obra: precio fijo o por horas. */
    laborMode: text({ enum: LABOR_MODES }),
    description: text().notNull(),
    /** Piezas, veces u horas. */
    quantity: numeric({ precision: 10, scale: 2 }).notNull(),
    /** Precio unitario o tarifa por hora, sin IVA. */
    unitPrice: numeric({ precision: 12, scale: 2 }).notNull(),
    discountPercent: numeric({ precision: 5, scale: 2 }).notNull().default('0'),
    ...timestamps,
  },
  (t) => [index().on(t.workshopId, t.orderId, t.position), index().on(t.partId), index().on(t.serviceId)],
)

export type OrderItemRow = typeof orderItems.$inferSelect

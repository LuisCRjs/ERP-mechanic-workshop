import {
  BELONGINGS,
  INSPECTION_RESULTS,
  PHOTO_STAGES,
  WORK_STOPS,
  DISCOUNT_TYPES,
  FUEL_LEVELS,
  ITEM_KINDS,
  LABOR_MODES,
  ORDER_STATUSES,
  PART_ORDER_METHODS,
  PART_REQUEST_STATUSES,
  PART_RESOLUTIONS,
  PRICE_REVIEWS,
} from '@erp/shared'
import { sql } from 'drizzle-orm'
import { suppliers } from './suppliers.ts'
import { boolean, date, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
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
    /** Mecánico responsable; vacío = sin asignar. */
    mechanicId: uuid().references(() => users.id),
    /** Cuándo llegó a su estado actual: para saber cuánto lleva esperando. */
    statusChangedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Cuándo se envió la cotización al cliente; vacío si no se ha enviado o ya cambió de estado. */
    quoteSentAt: timestamp({ withTimezone: true }),
    /** Cuándo la autorizó el cliente: la primera aprobada aparta la existencia. Vacío si volvió a antes de aprobarse. */
    approvedAt: timestamp({ withTimezone: true }),
    /** Quién del mostrador atiende el pendiente. */
    takenById: uuid().references(() => users.id),
    /** Lo que encontró el mecánico: la falla o, en un preventivo, la revisión. */
    diagnosis: text(),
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
    /** Si el cliente quiere factura; vacío = no se le ha preguntado. */
    wantsInvoice: boolean(),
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
    index().on(t.workshopId, t.mechanicId, t.status),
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
    /** Último costo de la refacción al cotizarla (sin IVA), para avisar si al comprarla salió más cara. */
    unitCost: numeric({ precision: 12, scale: 4 }),
    /** Solo mano de obra: cuándo la marcó hecha el mecánico. */
    doneAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.workshopId, t.orderId, t.position), index().on(t.partId), index().on(t.serviceId)],
)

export type OrderItemRow = typeof orderItems.$inferSelect

/** Avances del trabajo, escritos por el mecánico o el mostrador. Solo inserciones. */
export const orderNotes = pgTable(
  'order_notes',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id, { onDelete: 'cascade' }),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    text: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.workshopId, t.orderId, t.createdAt)],
)

export type OrderNoteRow = typeof orderNotes.$inferSelect

/**
 * Refacciones pedidas (o apartadas y rechazadas) para una partida de la orden.
 * Si una entrada trae solo una parte de lo pedido, el renglón se divide.
 */
export const orderPartRequests = pgTable(
  'order_part_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id, { onDelete: 'cascade' }),
    /** Vacío si la partida se quitó: la pieza pedida sigue en camino. */
    orderItemId: uuid().references(() => orderItems.id, { onDelete: 'set null' }),
    partId: uuid()
      .notNull()
      .references(() => parts.id),
    description: text().notNull(),
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
    status: text({ enum: PART_REQUEST_STATUSES }).notNull(),
    method: text({ enum: PART_ORDER_METHODS }),
    /** Vacío solo si la pieza rechazada salió del almacén. */
    supplierId: uuid().references(() => suppliers.id),
    promisedOn: date(),
    arrivedAt: timestamp({ withTimezone: true }),
    /** Entrada con que se capturó (módulo `inventory`; sin llave foránea). */
    receiptId: uuid(),
    capturedAt: timestamp({ withTimezone: true }),
    /** Costo por unidad de su entrada, sin IVA. */
    unitCost: numeric({ precision: 12, scale: 4 }),
    /** Costó más que lo cotizado: el Administrador decide. */
    priceReview: text({ enum: PRICE_REVIEWS }),
    /** Por qué no le quedó al vehículo. */
    note: text(),
    resolution: text({ enum: PART_RESOLUTIONS }),
    ...timestamps,
  },
  (t) => [
    index().on(t.workshopId, t.status),
    index().on(t.orderId),
    index().on(t.workshopId, t.partId),
    index().on(t.receiptId),
  ],
)

export type OrderPartRequestRow = typeof orderPartRequests.$inferSelect

/**
 * Periodos de trabajo del mecánico en una orden. Sin `ended_at` = trabaja ahora.
 * Un mecánico solo trabaja en una orden a la vez.
 */
export const orderWorkSessions = pgTable(
  'order_work_sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id, { onDelete: 'cascade' }),
    mechanicId: uuid()
      .notNull()
      .references(() => users.id),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp({ withTimezone: true }),
    endReason: text({ enum: WORK_STOPS }),
    note: text(),
  },
  (t) => [
    index().on(t.workshopId, t.orderId),
    uniqueIndex('order_work_sessions_open_mechanic').on(t.mechanicId).where(sql`${t.endedAt} is null`),
    uniqueIndex('order_work_sessions_open_order').on(t.orderId).where(sql`${t.endedAt} is null`),
  ],
)

export type OrderWorkSessionRow = typeof orderWorkSessions.$inferSelect

/** Lista de revisión: solo los puntos revisados. */
export const orderInspection = pgTable(
  'order_inspection',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id, { onDelete: 'cascade' }),
    /** Clave de `INSPECTION_AREAS`. */
    point: text().notNull(),
    result: text({ enum: INSPECTION_RESULTS }).notNull(),
    note: text(),
    ...timestamps,
  },
  (t) => [uniqueIndex('order_inspection_order_id_point_unique').on(t.orderId, t.point)],
)

/** Fotos de la orden. El archivo vive en S3 (o en una carpeta, en desarrollo); aquí solo su llave. */
export const orderPhotos = pgTable(
  'order_photos',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id, { onDelete: 'cascade' }),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    stage: text({ enum: PHOTO_STAGES }).notNull(),
    storageKey: text().notNull(),
    mimeType: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.workshopId, t.orderId, t.createdAt)],
)

/**
 * Lo que pide el mecánico en genérico. Está pendiente mientras no tenga partida
 * ni motivo de descarte: si la partida que lo atendió se borra, vuelve a estarlo.
 */
export const orderItemDrafts = pgTable(
  'order_item_drafts',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    orderId: uuid()
      .notNull()
      .references(() => serviceOrders.id, { onDelete: 'cascade' }),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    kind: text({ enum: ITEM_KINDS }).notNull(),
    description: text().notNull(),
    quantity: numeric({ precision: 10, scale: 2 }).notNull(),
    /** Paquete de servicio del que salió; null si lo pidió el mecánico. */
    packageName: text(),
    orderItemId: uuid().references(() => orderItems.id, { onDelete: 'set null' }),
    dismissReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.workshopId, t.orderId), index().on(t.orderItemId)],
)

export type OrderItemDraftRow = typeof orderItemDrafts.$inferSelect

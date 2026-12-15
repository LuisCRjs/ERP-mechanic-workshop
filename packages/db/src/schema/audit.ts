import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users.ts'
import { workshops } from './workshops.ts'

/*
 * Bitácora de auditoría: quién cambió qué y cuándo. Pertenece al módulo `audit`;
 * los demás módulos registran eventos llamando a su servicio, dentro de la misma
 * transacción que el cambio (si el cambio se revierte, el evento también).
 * Solo se insertan filas: nunca se editan ni se borran.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid().primaryKey().defaultRandom(),
    workshopId: uuid()
      .notNull()
      .references(() => workshops.id),
    /** Qué tipo de cosa cambió (`service_order`, …). */
    entityType: text().notNull(),
    entityId: uuid().notNull(),
    /** Qué pasó (`created`, `status_changed`, …); el módulo dueño define los valores. */
    action: text().notNull(),
    actorId: uuid()
      .notNull()
      .references(() => users.id),
    /** Detalle del evento; su forma depende de la acción. */
    data: jsonb().notNull().default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.workshopId, t.entityType, t.entityId, t.createdAt)],
)

export type AuditLogRow = typeof auditLog.$inferSelect

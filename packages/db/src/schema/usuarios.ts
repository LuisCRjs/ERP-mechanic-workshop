import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { timestamps } from './_columns.ts'
import { talleres } from './talleres.ts'

/*
 * Tablas de autenticación (Better Auth). Pertenecen al módulo `usuarios`.
 * Los nombres de campo siguen los que Better Auth espera; las tablas se
 * renombran vía `modelName` en la configuración de auth.
 */

export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid().primaryKey().defaultRandom(),
    tallerId: uuid()
      .notNull()
      .references(() => talleres.id),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    role: text().notNull(),
    // Plugin admin: un usuario "baneado" es un usuario desactivado.
    banned: boolean().notNull().default(false),
    banReason: text(),
    banExpires: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.tallerId)],
)

export const sesiones = pgTable(
  'sesiones',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    impersonatedBy: uuid(),
    ...timestamps,
  },
  (t) => [index().on(t.userId)],
)

export const cuentas = pgTable(
  'cuentas',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    ...timestamps,
  },
  (t) => [index().on(t.userId)],
)

export const verificaciones = pgTable(
  'verificaciones',
  {
    id: uuid().primaryKey().defaultRandom(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.identifier)],
)

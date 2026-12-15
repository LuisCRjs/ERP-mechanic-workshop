import { type AnyColumn, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema/index.ts'

export type Db = ReturnType<typeof createDb>['db']

export function createDb(databaseUrl: string, options: { max?: number } = {}) {
  const client = postgres(databaseUrl, { max: options.max ?? 10 })
  const db = drizzle({ client, schema, casing: 'snake_case' })
  return { db, client }
}

/** Transacción de Drizzle: misma API de consultas que `Db`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
/** Conexión con la que trabajan los repos: la base o una transacción en curso. */
export type DbConn = Db | Tx

/**
 * Ordena texto como en español (acentos y mayúsculas no rompen el orden alfabético).
 * La imagen alpine de Postgres usa musl, que compara byte a byte aunque la base
 * diga en_US.utf8; por eso se usa la colación ICU explícita.
 */
export const spanishOrder = (column: AnyColumn) => sql`${column} collate "es-MX-x-icu"`

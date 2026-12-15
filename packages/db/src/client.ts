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

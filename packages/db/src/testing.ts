import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'
import { runMigrations } from './migrate.ts'

export const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')

/**
 * Recrea desde cero una base de pruebas y le aplica migraciones + semilla.
 * Pensado para el `globalSetup` de Vitest y para el experimento de cobros
 * (`pnpm experiment`). Nunca usar con la base de desarrollo.
 */
export async function prepareTestDatabase(url: string) {
  const destination = new URL(url)
  const name = destination.pathname.slice(1)
  if (!/_(test|experiment)$/.test(name)) {
    throw new Error(`Por seguridad, la base de pruebas debe terminar en _test o _experiment (recibí "${name}")`)
  }
  const server = new URL(destination)
  server.pathname = '/postgres'

  const admin = postgres(server.toString(), { max: 1, onnotice: () => {} })
  try {
    await admin.unsafe(`drop database if exists "${name}" with (force)`)
    await admin.unsafe(`create database "${name}"`)
  } catch (err) {
    throw new Error(`No se pudo preparar la base de pruebas en ${destination.host}. ¿Está corriendo Postgres? (pnpm db:up)`, {
      cause: err,
    })
  } finally {
    await admin.end()
  }
  await runMigrations(url, MIGRATIONS_DIR)
}

/** Para probar la carga del catálogo del SAT. */
export { loadSatCatalog } from './sat-catalog.ts'

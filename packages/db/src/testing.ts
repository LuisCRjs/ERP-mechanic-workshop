import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'
import { runMigrations } from './migrate.ts'

export const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')

/**
 * Recrea desde cero una base de pruebas y le aplica migraciones + semilla.
 * Pensado para el `globalSetup` de Vitest. Nunca usar con la base de desarrollo.
 */
export async function prepararBaseDePruebas(url: string) {
  const destino = new URL(url)
  const nombre = destino.pathname.slice(1)
  if (!nombre.endsWith('_test')) {
    throw new Error(`Por seguridad, la base de pruebas debe terminar en _test (recibí "${nombre}")`)
  }
  const servidor = new URL(destino)
  servidor.pathname = '/postgres'

  const admin = postgres(servidor.toString(), { max: 1, onnotice: () => {} })
  try {
    await admin.unsafe(`drop database if exists "${nombre}" with (force)`)
    await admin.unsafe(`create database "${nombre}"`)
  } catch (err) {
    throw new Error(`No se pudo preparar la base de pruebas en ${destino.host}. ¿Está corriendo Postgres? (pnpm db:up)`, {
      cause: err,
    })
  } finally {
    await admin.end()
  }
  await runMigrations(url, MIGRATIONS_DIR)
}

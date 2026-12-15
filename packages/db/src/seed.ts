import { TALLER_DEFAULT_ID, TALLER_DEFAULT_NOMBRE } from '@erp/shared'
import type { Db } from './client.ts'
import { talleres } from './schema/index.ts'

/** Idempotente: crea el taller semilla si no existe. */
export async function seed(db: Db) {
  await db
    .insert(talleres)
    .values({ id: TALLER_DEFAULT_ID, nombre: TALLER_DEFAULT_NOMBRE })
    .onConflictDoNothing({ target: talleres.id })
}

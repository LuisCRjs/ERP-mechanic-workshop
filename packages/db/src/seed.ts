import { DEFAULT_WORKSHOP_ID, DEFAULT_WORKSHOP_NAME } from '@erp/shared'
import type { Db } from './client.ts'
import { workshops } from './schema/index.ts'

/** Idempotente: crea el taller semilla si no existe. */
export async function seed(db: Db) {
  await db
    .insert(workshops)
    .values({ id: DEFAULT_WORKSHOP_ID, name: DEFAULT_WORKSHOP_NAME })
    .onConflictDoNothing({ target: workshops.id })
}

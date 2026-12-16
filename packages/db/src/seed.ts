import { COUNTER_SUPPLIER_NAME, DEFAULT_WORKSHOP_ID, DEFAULT_WORKSHOP_NAME } from '@erp/shared'
import { and, eq } from 'drizzle-orm'
import type { Db } from './client.ts'
import { locations, priceLists, suppliers, workshops } from './schema/index.ts'

/** Idempotente: crea el taller semilla y sus datos mínimos si no existen. */
export async function seed(db: Db) {
  await db
    .insert(workshops)
    .values({ id: DEFAULT_WORKSHOP_ID, name: DEFAULT_WORKSHOP_NAME })
    .onConflictDoNothing({ target: workshops.id })
  await seedInventory(db, DEFAULT_WORKSHOP_ID)
}

/**
 * Almacén principal y listas de precios iniciales. Solo si el taller aún no
 * tiene ninguno: si el Administrador los renombra, no se vuelven a crear.
 */
export async function seedInventory(db: Db, workshopId: string) {
  const [location] = await db.select({ id: locations.id }).from(locations).where(eq(locations.workshopId, workshopId)).limit(1)
  if (!location) {
    await db.insert(locations).values({ workshopId, name: 'Almacén principal', isDefault: true })
  }

  const [list] = await db.select({ id: priceLists.id }).from(priceLists).where(eq(priceLists.workshopId, workshopId)).limit(1)
  if (!list) {
    await db.insert(priceLists).values([
      { workshopId, name: 'Menudeo', defaultMarginPercent: '40', isDefault: true, position: 0 },
      { workshopId, name: 'Mayoreo', defaultMarginPercent: '25', position: 1 },
    ])
  }

  // Proveedor genérico para compras sueltas de contado.
  const [counter] = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.workshopId, workshopId), eq(suppliers.isCounter, true)))
  if (!counter) await db.insert(suppliers).values({ workshopId, name: COUNTER_SUPPLIER_NAME, isCounter: true })
}

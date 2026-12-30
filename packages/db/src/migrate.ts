import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { createDb } from './client.ts'
import { loadSatCatalog } from './sat-catalog.ts'
import { seed } from './seed.ts'

/**
 * Aplica migraciones pendientes y la semilla.
 * En desarrollo: `pnpm db:migrate`. En producción lo ejecuta el contenedor
 * de la API antes de arrancar (MIGRATIONS_DIR apunta a la carpeta copiada).
 */
export async function runMigrations(databaseUrl: string, migrationsFolder: string) {
  const { db, client } = createDb(databaseUrl, { max: 1 })
  try {
    await migrate(db, { migrationsFolder })
    await seed(db)
    // Junto a las migraciones, también en el contenedor de producción.
    await loadSatCatalog(db, path.resolve(migrationsFolder, '../data/sat-catalog.tsv.gz'))
  } finally {
    await client.end()
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('DATABASE_URL no está definida')
    process.exit(1)
  }
  const folder =
    process.env.MIGRATIONS_DIR ??
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')
  await runMigrations(url, folder)
  console.log('Migraciones y semilla aplicadas')
}

import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { eq, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import { satCatalogVersion } from './schema/index.ts'

/**
 * Carga los catálogos del SAT (`data/sat-catalog.tsv.gz`, ver scripts/build-sat-catalog.ts)
 * si la base tiene otra versión. Se reemplazan completos: nada apunta a ellos con llave foránea.
 */
export async function loadSatCatalog(db: Db, file: string) {
  if (!existsSync(file)) throw new Error(`Falta el catálogo del SAT: ${file}`)
  const rows = gunzipSync(readFileSync(file)).toString('utf8').split('\n').map((l) => l.split('\t'))
  const version = rows[0]![1]!
  const [loaded] = await db.select().from(satCatalogVersion).where(eq(satCatalogVersion.id, 1))
  if (loaded?.version === version) return
  // En un solo texto: 52 mil renglones serían demasiados parámetros.
  const json = (kind: string) => JSON.stringify(rows.flatMap(([k, key, name, extra]) => (k === kind ? [{ key, name, extra: extra || null }] : [])))
  await db.transaction(async (tx) => {
    await tx.execute(sql`truncate sat_products, sat_units`)
    await tx.execute(sql`
      insert into sat_products (key, name, synonyms, search)
      select key, name, extra,
        setweight(to_tsvector('spanish', unaccent(name)), 'A') || setweight(to_tsvector('spanish', unaccent(coalesce(extra, ''))), 'B')
      from json_to_recordset(${json('P')}::json) as r(key text, name text, extra text)`)
    await tx.execute(sql`
      insert into sat_units (key, name, symbol)
      select key, name, extra from json_to_recordset(${json('U')}::json) as r(key text, name text, extra text)`)
    await tx.insert(satCatalogVersion).values({ id: 1, version }).onConflictDoUpdate({ target: satCatalogVersion.id, set: { version } })
  })
}

import { sql } from 'drizzle-orm'
import { check, customType, index, integer, pgTable, text } from 'drizzle-orm/pg-core'

/*
 * Catálogos del SAT para facturar (módulo `sat`). Son públicos e iguales para
 * todos, por eso no llevan `workshop_id`. Se cargan con la semilla (`sat-catalog.ts`).
 */

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' })

/** c_ClaveProdServ: qué se vende. */
export const satProducts = pgTable(
  'sat_products',
  {
    key: text().primaryKey(),
    name: text().notNull(),
    /** "Palabras similares" del SAT. */
    synonyms: text(),
    /** Nombre y similares sin acentos y en su raíz, para buscar. */
    search: tsvector().notNull(),
  },
  (t) => [index().using('gin', t.search)],
)

/** c_ClaveUnidad: en qué se mide. */
export const satUnits = pgTable('sat_units', {
  key: text().primaryKey(),
  name: text().notNull(),
  symbol: text(),
})

/** Qué versión está cargada (AAAAMMDD); un solo renglón. */
export const satCatalogVersion = pgTable(
  'sat_catalog_version',
  { id: integer().primaryKey(), version: text().notNull() },
  (t) => [check('sat_catalog_version_single', sql`${t.id} = 1`)],
)

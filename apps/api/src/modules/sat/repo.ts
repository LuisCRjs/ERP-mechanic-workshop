import { type DbConn, asc, inArray, like, satProducts, satUnits, sql } from '@erp/db'
import { PART_UNIT_SAT_KEYS, type SatProductKind, SERVICE_SAT_UNIT_KEY } from '@erp/shared'

const columns = { key: satProducts.key, name: satProducts.name }
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

/** Donde está casi todo lo de un taller: refacciones, motor, transmisión, lubricantes, filtros, baleros, bandas… */
const PREFERRED: Record<SatProductKind, string> = {
  part: '^(2517|2610(13|17)|2611|2612|1512|4016|4015|3117|3118|3912|3910|3116)',
  labor: '^7818',
}
/** De otros vehículos: solo si no hay nada mejor. */
const OTHERS = '(avion|aeronave|aeronautic|barco|buque|marin|maritim|tren|locomotor|ferrovi|ferrocarril|biciclet|espacial|tester|probador)'
const COMMON_UNITS = [...new Set([...Object.values(PART_UNIT_SAT_KEYS), SERVICE_SAT_UNIT_KEY, 'HUR'])]

export function createSatRepo(db: DbConn) {
  return {
    async productsByKey(keys: string[]) {
      return keys.length ? db.select(columns).from(satProducts).where(inArray(satProducts.key, keys)) : []
    },

    productsByPrefix: (prefix: string, limit: number) =>
      db.select(columns).from(satProducts).where(like(satProducts.key, `${prefix}%`)).orderBy(asc(satProducts.key)).limit(limit),

    /**
     * Las que tienen alguna de las palabras (solo letras y números). Cuenta más la primera, que es
     * la que dice qué es: "filtro de aire" es un filtro. La última puede estar a medio escribir.
     */
    searchProducts(words: string[], kind: SatProductKind, limit: number) {
      const query = (w: string, i: number) => sql`to_tsquery('spanish', ${i === words.length - 1 ? `${w}:*` : w})`
      const any = sql.join(words.map((w, i) => sql`${satProducts.search} @@ ${query(w, i)}`), sql` or `)
      const matched = sql.join(
        words.map((w, i) => sql`case when ${satProducts.search} @@ ${query(w, i)} then ${1 / (1 + i * 0.35)}::float else 0 end`),
        sql` + `,
      )
      const score = sql`(${matched})
        + case when ${satProducts.key} ~ ${PREFERRED[kind]} then 0.9 else 0 end
        - case when unaccent(${satProducts.name}) ~* ${OTHERS} then 1.2 else 0 end
        - length(${satProducts.name}) / 150.0`
      return db.select(columns).from(satProducts).where(sql`(${any})`).orderBy(sql`${score} desc`, asc(satProducts.key)).limit(limit)
    },

    /** Sin buscar nada, las que usa un taller. */
    searchUnits(q: string, limit: number) {
      const pattern = `%${escapeLike(q)}%`
      const common = inArray(satUnits.key, COMMON_UNITS)
      return db
        .select()
        .from(satUnits)
        .where(q ? sql`(unaccent(${satUnits.name}) ilike unaccent(${pattern}) or ${satUnits.key} = upper(${q}) or lower(${satUnits.symbol}) = lower(${q}))` : common)
        .orderBy(sql`(${satUnits.key} = upper(${q}) or lower(${satUnits.symbol}) is not distinct from lower(${q})) desc`, sql`(${common}) desc`, sql`length(${satUnits.name})`, asc(satUnits.key))
        .limit(limit)
    },
  }
}
export type SatRepo = ReturnType<typeof createSatRepo>

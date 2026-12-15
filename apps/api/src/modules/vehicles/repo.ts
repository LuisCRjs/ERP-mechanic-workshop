import { and, asc, count, type DbConn, eq, inArray, like, or, spanishOrder, sql, vehicles } from '@erp/db'
import type { VehicleInput } from '@erp/shared'

/** Escapa los comodines de LIKE para buscar el texto tal cual. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

/**
 * Cada palabra debe aparecer en las placas, el VIN (sin separadores),
 * la marca, el modelo, el color o el año. "versa abc" encuentra un Versa con placas ABC-123.
 */
function searchFilter(q: string) {
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 6)
  return and(
    ...terms.map((t) => {
      const pattern = `%${escapeLike(t)}%`
      const code = t.toUpperCase().replace(/[.-]/g, '')
      const codePattern = `%${escapeLike(code)}%`
      return or(
        code ? like(vehicles.plates, codePattern) : undefined,
        code ? like(vehicles.vin, codePattern) : undefined,
        sql`unaccent(${vehicles.make}) ilike unaccent(${pattern})`,
        sql`unaccent(${vehicles.model}) ilike unaccent(${pattern})`,
        sql`unaccent(${vehicles.color}) ilike unaccent(${pattern})`,
        /^\d{4}$/.test(t) ? eq(vehicles.year, Number(t)) : undefined,
      )
    }),
  )
}

export function createVehiclesRepo(db: DbConn) {
  return {
    async search(
      workshopId: string,
      { q, customerId, limit, offset }: { q?: string; customerId?: string; limit: number; offset: number },
    ) {
      const filter = and(
        eq(vehicles.workshopId, workshopId),
        customerId ? eq(vehicles.customerId, customerId) : undefined,
        q ? searchFilter(q) : undefined,
      )
      const [items, [total]] = await Promise.all([
        db
          .select()
          .from(vehicles)
          .where(filter)
          .orderBy(asc(spanishOrder(vehicles.make)), asc(spanishOrder(vehicles.model)), asc(vehicles.plates), asc(vehicles.id))
          .limit(limit)
          .offset(offset),
        db.select({ n: count() }).from(vehicles).where(filter),
      ])
      return { items, total: total?.n ?? 0 }
    },

    async get(workshopId: string, id: string) {
      const [row] = await db
        .select()
        .from(vehicles)
        .where(and(eq(vehicles.workshopId, workshopId), eq(vehicles.id, id)))
      return row ?? null
    },

    async getMany(workshopId: string, ids: string[]) {
      if (ids.length === 0) return []
      return db
        .select()
        .from(vehicles)
        .where(and(eq(vehicles.workshopId, workshopId), inArray(vehicles.id, ids)))
    },

    async searchIds(workshopId: string, q: string, limit: number) {
      const rows = await db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(and(eq(vehicles.workshopId, workshopId), searchFilter(q)))
        .limit(limit)
      return rows.map((r) => r.id)
    },

    async create(workshopId: string, data: VehicleInput) {
      const [row] = await db
        .insert(vehicles)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async update(workshopId: string, id: string, data: VehicleInput) {
      const [row] = await db
        .update(vehicles)
        .set(data)
        .where(and(eq(vehicles.workshopId, workshopId), eq(vehicles.id, id)))
        .returning()
      return row ?? null
    },
  }
}

export type VehiclesRepo = ReturnType<typeof createVehiclesRepo>

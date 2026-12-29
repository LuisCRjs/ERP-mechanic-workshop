import {
  and,
  asc,
  count,
  type DbConn,
  eq,
  inArray,
  serviceCategories,
  servicePackages,
  services,
  serviceSequences,
  spanishOrder,
  sql,
} from '@erp/db'
import type { CategoryInput, ServiceInput, ServicePackageInput } from '@erp/shared'

/** Escapa los comodines de LIKE para buscar el texto tal cual. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

type ServiceData = Omit<ServiceInput, 'code'> & { code: string; satUnitKey: string }

const columns = { service: services, categoryName: serviceCategories.name }

export function createServicesRepo(db: DbConn) {
  return {
    listCategories(workshopId: string) {
      return db
        .select()
        .from(serviceCategories)
        .where(eq(serviceCategories.workshopId, workshopId))
        .orderBy(asc(spanishOrder(serviceCategories.name)))
    },

    async getCategory(workshopId: string, id: string) {
      const [row] = await db
        .select()
        .from(serviceCategories)
        .where(and(eq(serviceCategories.workshopId, workshopId), eq(serviceCategories.id, id)))
      return row ?? null
    },

    async createCategory(workshopId: string, data: CategoryInput) {
      const [row] = await db
        .insert(serviceCategories)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async updateCategory(workshopId: string, id: string, data: CategoryInput) {
      const [row] = await db
        .update(serviceCategories)
        .set(data)
        .where(and(eq(serviceCategories.workshopId, workshopId), eq(serviceCategories.id, id)))
        .returning()
      return row ?? null
    },

    /** Cada palabra debe aparecer en el código o el nombre (sin importar acentos). */
    async search(
      workshopId: string,
      opts: { q?: string; categoryId?: string; active: boolean; limit: number; offset: number },
    ) {
      const terms = opts.q ? opts.q.split(/\s+/).filter(Boolean).slice(0, 6) : []
      const filter = and(
        eq(services.workshopId, workshopId),
        eq(services.active, opts.active),
        opts.categoryId ? eq(services.categoryId, opts.categoryId) : undefined,
        ...terms.map((t) => {
          const pattern = `%${escapeLike(t)}%`
          return sql`(unaccent(${services.name}) ilike unaccent(${pattern}) or ${services.code} ilike ${pattern})`
        }),
      )
      const [items, [total]] = await Promise.all([
        db
          .select(columns)
          .from(services)
          .leftJoin(serviceCategories, eq(serviceCategories.id, services.categoryId))
          .where(filter)
          .orderBy(asc(spanishOrder(services.name)), asc(services.code))
          .limit(opts.limit)
          .offset(opts.offset),
        db.select({ n: count() }).from(services).where(filter),
      ])
      return { items, total: total?.n ?? 0 }
    },

    async getMany(workshopId: string, ids: string[]) {
      if (ids.length === 0) return []
      return db
        .select(columns)
        .from(services)
        .leftJoin(serviceCategories, eq(serviceCategories.id, services.categoryId))
        .where(and(eq(services.workshopId, workshopId), inArray(services.id, ids)))
    },

    listPackages(workshopId: string) {
      return db.select().from(servicePackages).where(eq(servicePackages.workshopId, workshopId)).orderBy(asc(spanishOrder(servicePackages.name)))
    },

    async getPackage(workshopId: string, id: string) {
      const [row] = await db.select().from(servicePackages).where(and(eq(servicePackages.workshopId, workshopId), eq(servicePackages.id, id)))
      return row ?? null
    },

    async createPackage(workshopId: string, data: ServicePackageInput) {
      const [row] = await db.insert(servicePackages).values({ ...data, workshopId }).returning()
      return row!
    },

    async updatePackage(workshopId: string, id: string, data: ServicePackageInput) {
      const [row] = await db
        .update(servicePackages)
        .set(data)
        .where(and(eq(servicePackages.workshopId, workshopId), eq(servicePackages.id, id)))
        .returning()
      return row ?? null
    },

    async deletePackage(workshopId: string, id: string) {
      const rows = await db
        .delete(servicePackages)
        .where(and(eq(servicePackages.workshopId, workshopId), eq(servicePackages.id, id)))
        .returning({ id: servicePackages.id })
      return rows.length > 0
    },

    async codeExists(workshopId: string, code: string) {
      const [row] = await db
        .select({ id: services.id })
        .from(services)
        .where(and(eq(services.workshopId, workshopId), eq(services.code, code)))
      return Boolean(row)
    },

    /** Siguiente folio de servicio; el upsert bloquea el contador hasta el fin de la transacción. */
    async nextNumber(workshopId: string) {
      const [seq] = await db
        .insert(serviceSequences)
        .values({ workshopId, lastNumber: 1 })
        .onConflictDoUpdate({
          target: serviceSequences.workshopId,
          set: { lastNumber: sql`${serviceSequences.lastNumber} + 1` },
        })
        .returning({ n: serviceSequences.lastNumber })
      return seq!.n
    },

    async insert(workshopId: string, data: ServiceData) {
      const [row] = await db
        .insert(services)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    /** Claves del SAT de cada servicio; sin clave propia, la de su categoría. */
    async satKeys(workshopId: string, ids: string[]) {
      if (ids.length === 0) return []
      return db
        .select({
          id: services.id,
          productKey: sql<string | null>`coalesce(${services.satProductKey}, ${serviceCategories.satProductKey})`,
          unitKey: services.satUnitKey,
        })
        .from(services)
        .leftJoin(serviceCategories, eq(serviceCategories.id, services.categoryId))
        .where(and(eq(services.workshopId, workshopId), inArray(services.id, ids)))
    },

    async update(workshopId: string, id: string, data: ServiceData) {
      const [row] = await db
        .update(services)
        .set(data)
        .where(and(eq(services.workshopId, workshopId), eq(services.id, id)))
        .returning()
      return row ?? null
    },
  }
}

export type ServicesRepo = ReturnType<typeof createServicesRepo>

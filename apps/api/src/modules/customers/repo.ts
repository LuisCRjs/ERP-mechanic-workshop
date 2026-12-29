import { and, asc, customers, spanishOrder, count, type DbConn, eq, ilike, inArray, isNull, like, or, sql } from '@erp/db'
import type { CustomerInput, InvoiceReceiver } from '@erp/shared'

/** Escapa los comodines de LIKE para buscar el texto tal cual. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

/** Dígitos del texto si parece (parte de) un teléfono: "55 1234-56" → "55123456". */
function phoneDigits(text: string) {
  const digits = text.replace(/\D/g, '')
  return /^[\d\s().+-]+$/.test(text) && digits.length >= 3 ? digits : null
}

/**
 * Cada palabra de la búsqueda debe aparecer en el nombre (sin importar acentos),
 * el correo, el RFC o el teléfono. "juan perez" encuentra "Juan Carlos Pérez".
 * Si toda la búsqueda parece un teléfono ("55 1234 56"), se buscan sus dígitos juntos.
 */
function searchFilter(q: string) {
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 6)
  const byTerms = and(
    ...terms.map((t) => {
      const pattern = `%${escapeLike(t)}%`
      const digits = phoneDigits(t)
      return or(
        sql`unaccent(${customers.name}) ilike unaccent(${pattern})`,
        ilike(customers.email, pattern),
        ilike(customers.rfc, pattern),
        digits ? like(customers.phone, `%${digits}%`) : undefined,
      )
    }),
  )
  const phone = phoneDigits(q)
  return phone ? or(like(customers.phone, `%${phone}%`), byTerms) : byTerms
}

export function createCustomersRepo(db: DbConn) {
  return {
    async search(workshopId: string, { q, limit, offset }: { q?: string; limit: number; offset: number }) {
      const filter = and(eq(customers.workshopId, workshopId), q ? searchFilter(q) : undefined)
      const [items, [total]] = await Promise.all([
        db.select().from(customers).where(filter).orderBy(asc(spanishOrder(customers.name)), asc(customers.id)).limit(limit).offset(offset),
        db.select({ n: count() }).from(customers).where(filter),
      ])
      return { items, total: total?.n ?? 0 }
    },

    async searchIds(workshopId: string, q: string, limit: number) {
      const rows = await db
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.workshopId, workshopId), searchFilter(q)))
        .limit(limit)
      return rows.map((r) => r.id)
    },

    async get(workshopId: string, id: string) {
      const [row] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.workshopId, workshopId), eq(customers.id, id)))
      return row ?? null
    },

    async getMany(workshopId: string, ids: string[]) {
      if (ids.length === 0) return []
      return db
        .select()
        .from(customers)
        .where(and(eq(customers.workshopId, workshopId), inArray(customers.id, ids)))
    },

    /** Nombre y RFC de todos los clientes (para no duplicar al importar). */
    async identities(workshopId: string) {
      return db.select({ id: customers.id, name: customers.name, rfc: customers.rfc }).from(customers).where(eq(customers.workshopId, workshopId))
    },

    async create(workshopId: string, data: CustomerInput) {
      const [row] = await db
        .insert(customers)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    /** Solo si el cliente no tenía correo. */
    async fillEmail(workshopId: string, id: string, email: string) {
      await db
        .update(customers)
        .set({ email })
        .where(and(eq(customers.workshopId, workshopId), eq(customers.id, id), isNull(customers.email)))
    },

    async setTaxData(workshopId: string, id: string, data: InvoiceReceiver) {
      await db
        .update(customers)
        .set(data)
        .where(and(eq(customers.workshopId, workshopId), eq(customers.id, id)))
    },

    async update(workshopId: string, id: string, data: CustomerInput) {
      const [row] = await db
        .update(customers)
        .set(data)
        .where(and(eq(customers.workshopId, workshopId), eq(customers.id, id)))
        .returning()
      return row ?? null
    },
  }
}

export type CustomersRepo = ReturnType<typeof createCustomersRepo>

import {
  and,
  asc,
  count,
  type DbConn,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  spanishOrder,
  sql,
  supplierPaymentAllocations,
  supplierPayments,
  suppliers,
} from '@erp/db'
import type { PaymentMethod, SupplierInput } from '@erp/shared'

/** Escapa los comodines de LIKE para buscar el texto tal cual. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

/** Cada palabra debe aparecer en el nombre, la razón social, el RFC o el contacto. */
function searchFilter(q: string) {
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 6)
  return and(
    ...terms.map((t) => {
      const pattern = `%${escapeLike(t)}%`
      return or(
        sql`unaccent(${suppliers.name}) ilike unaccent(${pattern})`,
        sql`unaccent(${suppliers.legalName}) ilike unaccent(${pattern})`,
        ilike(suppliers.rfc, pattern),
        sql`unaccent(${suppliers.contactName}) ilike unaccent(${pattern})`,
      )
    }),
  )
}

export function createSuppliersRepo(db: DbConn) {
  return {
    async search(
      workshopId: string,
      opts: { q?: string; active?: boolean; ids?: string[]; limit: number; offset: number },
    ) {
      const filter = and(
        eq(suppliers.workshopId, workshopId),
        opts.q ? searchFilter(opts.q) : undefined,
        opts.active !== undefined ? eq(suppliers.active, opts.active) : undefined,
        opts.ids ? (opts.ids.length ? inArray(suppliers.id, opts.ids) : sql`false`) : undefined,
      )
      const [items, [total]] = await Promise.all([
        db
          .select()
          .from(suppliers)
          .where(filter)
          .orderBy(asc(spanishOrder(suppliers.name)), asc(suppliers.id))
          .limit(opts.limit)
          .offset(opts.offset),
        db.select({ n: count() }).from(suppliers).where(filter),
      ])
      return { items, total: total?.n ?? 0 }
    },

    async searchIds(workshopId: string, q: string, limit: number) {
      const rows = await db
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(and(eq(suppliers.workshopId, workshopId), searchFilter(q)))
        .limit(limit)
      return rows.map((r) => r.id)
    },

    /** `lock` serializa los pagos del mismo proveedor (no se abona dos veces el mismo saldo). */
    async get(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.workshopId, workshopId), eq(suppliers.id, id)))
      const [row] = await (lock ? query.for('update') : query)
      return row ?? null
    },

    getMany(workshopId: string, ids: string[]) {
      if (ids.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.workshopId, workshopId), inArray(suppliers.id, ids)))
    },

    /** Por nombre exacto sin importar mayúsculas ni espacios de más. */
    async findByName(workshopId: string, name: string) {
      const [row] = await db
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.workshopId, workshopId), sql`lower(${suppliers.name}) = lower(${name.trim()})`))
      return row ?? null
    },

    async findByRfc(workshopId: string, rfc: string) {
      const [row] = await db
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.workshopId, workshopId), eq(suppliers.rfc, rfc.toUpperCase())))
      return row ?? null
    },

    async create(workshopId: string, data: SupplierInput) {
      const [row] = await db
        .insert(suppliers)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async update(workshopId: string, id: string, data: SupplierInput) {
      const [row] = await db
        .update(suppliers)
        .set(data)
        .where(and(eq(suppliers.workshopId, workshopId), eq(suppliers.id, id)))
        .returning()
      return row ?? null
    },

    // ── Pagos ───────────────────────────────────────────────────────────────

    /** Lo abonado a cada entrada en pagos vigentes (no cancelados). */
    async paidByReceipt(workshopId: string, receiptIds: string[]) {
      if (receiptIds.length === 0) return new Map<string, string>()
      const rows = await db
        .select({
          receiptId: supplierPaymentAllocations.receiptId,
          paid: sql<string>`sum(${supplierPaymentAllocations.amount})::numeric(14,2)`,
        })
        .from(supplierPaymentAllocations)
        .innerJoin(supplierPayments, eq(supplierPayments.id, supplierPaymentAllocations.paymentId))
        .where(
          and(
            eq(supplierPaymentAllocations.workshopId, workshopId),
            inArray(supplierPaymentAllocations.receiptId, receiptIds),
            isNull(supplierPayments.cancelledAt),
          ),
        )
        .groupBy(supplierPaymentAllocations.receiptId)
      return new Map(rows.map((r) => [r.receiptId, r.paid]))
    },

    listPayments(workshopId: string, supplierId: string) {
      return db
        .select()
        .from(supplierPayments)
        .where(and(eq(supplierPayments.workshopId, workshopId), eq(supplierPayments.supplierId, supplierId)))
        .orderBy(desc(supplierPayments.paidOn), desc(supplierPayments.createdAt))
    },

    listAllocations(workshopId: string, paymentIds: string[]) {
      if (paymentIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(supplierPaymentAllocations)
        .where(
          and(
            eq(supplierPaymentAllocations.workshopId, workshopId),
            inArray(supplierPaymentAllocations.paymentId, paymentIds),
          ),
        )
    },

    async getPayment(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(supplierPayments)
        .where(and(eq(supplierPayments.workshopId, workshopId), eq(supplierPayments.id, id)))
      const [row] = await (lock ? query.for('update') : query)
      return row ?? null
    },

    async insertPayment(
      workshopId: string,
      data: {
        supplierId: string
        paidOn: string
        method: PaymentMethod
        reference: string | null
        notes: string | null
        amount: string
        createdById: string
        allocations: { receiptId: string; amount: string }[]
      },
    ) {
      const { allocations, ...payment } = data
      const [row] = await db
        .insert(supplierPayments)
        .values({ ...payment, workshopId })
        .returning()
      await db
        .insert(supplierPaymentAllocations)
        .values(allocations.map((a) => ({ ...a, workshopId, paymentId: row!.id })))
      return row!
    },

    async cancelPayment(workshopId: string, id: string, data: { cancelledById: string; cancelReason: string }) {
      await db
        .update(supplierPayments)
        .set({ ...data, cancelledAt: new Date() })
        .where(and(eq(supplierPayments.workshopId, workshopId), eq(supplierPayments.id, id)))
    },
  }
}

export type SuppliersRepo = ReturnType<typeof createSuppliersRepo>

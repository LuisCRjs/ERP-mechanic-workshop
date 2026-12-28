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
  creditNoteSequences,
  sql,
  supplierCreditAllocations,
  supplierCreditNoteLines,
  supplierCreditNotes,
  supplierPaymentAllocations,
  supplierPayments,
  suppliers,
} from '@erp/db'
import type { CreditNoteLineInput, PayableKind, PaymentMethod, SupplierInput } from '@erp/shared'

export type CreditNoteData = {
  number: number
  supplierId: string
  issuedOn: string
  supplierInvoice: string | null
  cfdiUuid: string | null
  subtotal: string
  tax: string
  total: string
  notes: string | null
  createdById: string
  lines: CreditNoteLineInput[]
}

export type DocumentAllocation = ({ receiptId: string } | { expenseId: string }) & { amount: string }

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

    /**
     * `lock` serializa lo que mueve su deuda (ver `debt.ts`). No estorba a quien
     * solo lo referencia por llave foránea, como una entrada que se aplica.
     */
    async get(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.workshopId, workshopId), eq(suppliers.id, id)))
      const [row] = await (lock ? query.for('no key update') : query)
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

    /** Lo abonado a cada entrada o gasto en pagos vigentes (no cancelados). */
    async paidByDocument(workshopId: string, kind: PayableKind, ids: string[]) {
      if (ids.length === 0) return new Map<string, string>()
      const column = kind === 'expense' ? supplierPaymentAllocations.expenseId : supplierPaymentAllocations.receiptId
      const rows = await db
        .select({ id: column, paid: sql<string>`sum(${supplierPaymentAllocations.amount})::numeric(14,2)` })
        .from(supplierPaymentAllocations)
        .innerJoin(supplierPayments, eq(supplierPayments.id, supplierPaymentAllocations.paymentId))
        .where(and(eq(supplierPaymentAllocations.workshopId, workshopId), inArray(column, ids), isNull(supplierPayments.cancelledAt)))
        .groupBy(column)
      return new Map(rows.map((r) => [r.id!, r.paid]))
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
        allocations: DocumentAllocation[]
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

    // ── Notas de crédito ────────────────────────────────────────────────────

    /** Lo que restan a cada entrada o gasto las notas de crédito vigentes. */
    async creditedByDocument(workshopId: string, kind: PayableKind, ids: string[]) {
      if (ids.length === 0) return new Map<string, string>()
      const column = kind === 'expense' ? supplierCreditAllocations.expenseId : supplierCreditAllocations.receiptId
      const rows = await db
        .select({ id: column, credited: sql<string>`sum(${supplierCreditAllocations.amount})::numeric(14,2)` })
        .from(supplierCreditAllocations)
        .innerJoin(supplierCreditNotes, eq(supplierCreditNotes.id, supplierCreditAllocations.creditNoteId))
        .where(and(eq(supplierCreditAllocations.workshopId, workshopId), inArray(column, ids), isNull(supplierCreditNotes.cancelledAt)))
        .groupBy(column)
      return new Map(rows.map((r) => [r.id!, r.credited]))
    },

    async nextCreditNoteNumber(workshopId: string) {
      const [seq] = await db
        .insert(creditNoteSequences)
        .values({ workshopId, lastNumber: 1 })
        .onConflictDoUpdate({ target: creditNoteSequences.workshopId, set: { lastNumber: sql`${creditNoteSequences.lastNumber} + 1` } })
        .returning({ n: creditNoteSequences.lastNumber })
      return seq!.n
    },

    async insertCreditNote(workshopId: string, data: CreditNoteData) {
      const { lines, ...note } = data
      const [row] = await db
        .insert(supplierCreditNotes)
        .values({ ...note, workshopId })
        .returning()
      await db.insert(supplierCreditNoteLines).values(lines.map((l, position) => ({ ...l, workshopId, creditNoteId: row!.id, position })))
      return row!
    },

    async getCreditNote(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(supplierCreditNotes)
        .where(and(eq(supplierCreditNotes.workshopId, workshopId), eq(supplierCreditNotes.id, id)))
      const [row] = await (lock ? query.for('update') : query)
      return row ?? null
    },

    /** Notas de un proveedor (o de todos), de la más nueva a la más vieja. */
    listCreditNotes(workshopId: string, opts: { supplierId?: string }) {
      return db
        .select()
        .from(supplierCreditNotes)
        .where(
          and(
            eq(supplierCreditNotes.workshopId, workshopId),
            opts.supplierId ? eq(supplierCreditNotes.supplierId, opts.supplierId) : undefined,
          ),
        )
        .orderBy(desc(supplierCreditNotes.issuedOn), desc(supplierCreditNotes.number))
    },

    listCreditNoteLines(workshopId: string, noteIds: string[]) {
      if (noteIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(supplierCreditNoteLines)
        .where(and(eq(supplierCreditNoteLines.workshopId, workshopId), inArray(supplierCreditNoteLines.creditNoteId, noteIds)))
        .orderBy(asc(supplierCreditNoteLines.position))
    },

    listCreditAllocations(workshopId: string, noteIds: string[]) {
      if (noteIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(supplierCreditAllocations)
        .where(and(eq(supplierCreditAllocations.workshopId, workshopId), inArray(supplierCreditAllocations.creditNoteId, noteIds)))
        .orderBy(asc(supplierCreditAllocations.createdAt))
    },

    async insertCreditAllocations(workshopId: string, creditNoteId: string, createdById: string, allocations: DocumentAllocation[]) {
      if (allocations.length === 0) return
      await db.insert(supplierCreditAllocations).values(allocations.map((a) => ({ ...a, workshopId, creditNoteId, createdById })))
    },

    async cancelCreditNote(workshopId: string, id: string, data: { cancelledById: string; cancelReason: string }) {
      await db
        .update(supplierCreditNotes)
        .set({ ...data, cancelledAt: new Date() })
        .where(and(eq(supplierCreditNotes.workshopId, workshopId), eq(supplierCreditNotes.id, id)))
    },

    /** Nota vigente con ese folio fiscal. */
    async creditNoteByCfdiUuid(workshopId: string, uuid: string) {
      const [row] = await db
        .select({ id: supplierCreditNotes.id, number: supplierCreditNotes.number })
        .from(supplierCreditNotes)
        .where(
          and(
            eq(supplierCreditNotes.workshopId, workshopId),
            eq(supplierCreditNotes.cfdiUuid, uuid.toUpperCase()),
            isNull(supplierCreditNotes.cancelledAt),
          ),
        )
      return row ?? null
    },
  }
}

export type SuppliersRepo = ReturnType<typeof createSuppliersRepo>

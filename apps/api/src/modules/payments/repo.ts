import { and, asc, bankAccounts, customerPayments, type DbConn, desc, eq, inArray, isNull, saleNotes, saleNoteSequences, sql } from '@erp/db'
import type { BankAccountInput, CustomerPaymentKind, CustomerPaymentMethod } from '@erp/shared'

export type PaymentSums = {
  paid: string
  refunded: string
  /** Lo que entró por terminal o a una cuenta fiscal, ya sin lo devuelto por ahí mismo. */
  fiscal: string
  /** Día del último cobro. */
  lastPaidOn: string | null
}

export function createPaymentsRepo(db: DbConn) {
  return {
    /** Cobros y devoluciones vigentes (no cancelados) por orden. Las órdenes sin movimientos no aparecen. */
    async sumsByOrder(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return new Map<string, PaymentSums>()
      const rows = await db
        .select({
          orderId: customerPayments.orderId,
          paid: sql<string>`coalesce(sum(${customerPayments.amount}) filter (where ${customerPayments.kind} = 'payment'), 0)::numeric(14,2)`,
          refunded: sql<string>`coalesce(sum(${customerPayments.amount}) filter (where ${customerPayments.kind} = 'refund'), 0)::numeric(14,2)`,
          fiscal: sql<string>`coalesce(sum(case when ${customerPayments.kind} = 'refund' then -${customerPayments.amount} else ${customerPayments.amount} end) filter (where ${customerPayments.fiscal}), 0)::numeric(14,2)`,
          lastPaidOn: sql<string | null>`(max(${customerPayments.paidOn}) filter (where ${customerPayments.kind} = 'payment'))::text`,
        })
        .from(customerPayments)
        .where(
          and(
            eq(customerPayments.workshopId, workshopId),
            inArray(customerPayments.orderId, orderIds),
            isNull(customerPayments.cancelledAt),
          ),
        )
        .groupBy(customerPayments.orderId)
      return new Map<string, PaymentSums>(rows.map(({ orderId, ...sums }) => [orderId, sums]))
    },

    /** Órdenes cuyo último cobro vigente cae entre esas fechas. */
    async ordersLastPaid(workshopId: string, from: string, to: string) {
      const last = sql`max(${customerPayments.paidOn})`
      const rows = await db
        .select({ orderId: customerPayments.orderId })
        .from(customerPayments)
        .where(and(eq(customerPayments.workshopId, workshopId), eq(customerPayments.kind, 'payment'), isNull(customerPayments.cancelledAt)))
        .groupBy(customerPayments.orderId)
        .having(sql`${last} between ${from} and ${to}`)
      return rows.map((r) => r.orderId)
    },

    async listByOrders(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return []
      return db
        .select()
        .from(customerPayments)
        .where(and(eq(customerPayments.workshopId, workshopId), inArray(customerPayments.orderId, orderIds)))
        .orderBy(desc(customerPayments.paidOn), desc(customerPayments.createdAt))
    },

    /** Por fecha de cobro, ambas incluidas; también los cancelados. */
    listByDate(workshopId: string, from: string, to: string) {
      return db
        .select()
        .from(customerPayments)
        .where(and(eq(customerPayments.workshopId, workshopId), sql`${customerPayments.paidOn} between ${from} and ${to}`))
        .orderBy(desc(customerPayments.paidOn), desc(customerPayments.createdAt))
    },

    async get(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(customerPayments)
        .where(and(eq(customerPayments.workshopId, workshopId), eq(customerPayments.id, id)))
      const [row] = await (lock ? query.for('update') : query)
      return row ?? null
    },

    async insert(
      workshopId: string,
      data: {
        orderId: string
        customerId: string
        kind: CustomerPaymentKind
        paidOn: string
        method: CustomerPaymentMethod
        accountId: string | null
        fiscal: boolean
        amount: string
        reference: string | null
        notes: string | null
        createdById: string
      },
    ) {
      const [row] = await db
        .insert(customerPayments)
        .values({ ...data, workshopId })
        .returning()
      return row!
    },

    async cancel(workshopId: string, id: string, data: { cancelledById: string; cancelReason: string }) {
      await db
        .update(customerPayments)
        .set({ ...data, cancelledAt: new Date() })
        .where(and(eq(customerPayments.workshopId, workshopId), eq(customerPayments.id, id)))
    },

    // ── Cuentas de banco ──

    listAccounts(workshopId: string) {
      return db.select().from(bankAccounts).where(eq(bankAccounts.workshopId, workshopId)).orderBy(desc(bankAccounts.active), asc(bankAccounts.name))
    },

    /** Null si ya hay otra con ese nombre. */
    async insertAccount(workshopId: string, data: BankAccountInput) {
      const [row] = await db.insert(bankAccounts).values({ ...data, workshopId }).onConflictDoNothing().returning()
      return row ?? null
    },

    async updateAccount(workshopId: string, id: string, data: BankAccountInput) {
      const [row] = await db
        .update(bankAccounts)
        .set(data)
        .where(and(eq(bankAccounts.workshopId, workshopId), eq(bankAccounts.id, id)))
        .returning()
      return row ?? null
    },

    // ── Notas de venta ──

    async getNote(workshopId: string, orderId: string) {
      const [row] = await db
        .select()
        .from(saleNotes)
        .where(and(eq(saleNotes.workshopId, workshopId), eq(saleNotes.orderId, orderId)))
      return row ?? null
    },

    /** Con la orden bloqueada: el folio se toma en la misma transacción y no deja huecos. */
    async insertNote(workshopId: string, orderId: string, createdById: string) {
      const [seq] = await db
        .insert(saleNoteSequences)
        .values({ workshopId, lastNumber: 1 })
        .onConflictDoUpdate({ target: saleNoteSequences.workshopId, set: { lastNumber: sql`${saleNoteSequences.lastNumber} + 1` } })
        .returning({ n: saleNoteSequences.lastNumber })
      const [row] = await db.insert(saleNotes).values({ workshopId, orderId, createdById, number: seq!.n }).returning()
      return row!
    },
  }
}

export type PaymentsRepo = ReturnType<typeof createPaymentsRepo>

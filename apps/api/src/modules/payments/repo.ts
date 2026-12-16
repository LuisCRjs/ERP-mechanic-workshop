import { and, customerPayments, type DbConn, desc, eq, inArray, isNull, sql } from '@erp/db'
import type { CustomerPaymentKind, PaymentMethod } from '@erp/shared'

export function createPaymentsRepo(db: DbConn) {
  return {
    /** Cobros y devoluciones vigentes (no cancelados) por orden. Las órdenes sin movimientos no aparecen. */
    async sumsByOrder(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return new Map<string, { paid: string; refunded: string }>()
      const rows = await db
        .select({
          orderId: customerPayments.orderId,
          paid: sql<string>`coalesce(sum(${customerPayments.amount}) filter (where ${customerPayments.kind} = 'payment'), 0)::numeric(14,2)`,
          refunded: sql<string>`coalesce(sum(${customerPayments.amount}) filter (where ${customerPayments.kind} = 'refund'), 0)::numeric(14,2)`,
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
      return new Map(rows.map((r) => [r.orderId, { paid: r.paid, refunded: r.refunded }]))
    },

    listByOrder(workshopId: string, orderId: string) {
      return db
        .select()
        .from(customerPayments)
        .where(and(eq(customerPayments.workshopId, workshopId), eq(customerPayments.orderId, orderId)))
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
        method: PaymentMethod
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
  }
}

export type PaymentsRepo = ReturnType<typeof createPaymentsRepo>

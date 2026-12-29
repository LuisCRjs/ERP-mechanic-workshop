import { and, type DbConn, desc, eq, getTableColumns, inArray, invoices, paymentComplements, paymentComplementSequences, type PaymentComplementRow, sql } from '@erp/db'
import { LIVE_INVOICE_STATUSES } from '@erp/shared'

/** Todo menos el XML, que solo se lee para descargarlo o imprimirlo. */
const { xml: _xml, updatedAt: _updatedAt, cancelledById: _cancelledById, ...columns } = getTableColumns(paymentComplements)
export type ComplementData = Omit<PaymentComplementRow, 'xml' | 'updatedAt' | 'cancelledById'>

/** Lo que se manda a timbrar; en un reintento reemplaza a lo anterior. */
export type ComplementAttempt = Pick<PaymentComplementRow, 'invoiceId' | 'paidOn' | 'paymentForm' | 'amount' | 'installment' | 'previousBalance' | 'createdById'>

export function createComplementsRepo(db: DbConn) {
  const mine = (workshopId: string, id: string) => and(eq(paymentComplements.workshopId, workshopId), eq(paymentComplements.id, id))
  const live = inArray(paymentComplements.status, [...LIVE_INVOICE_STATUSES])

  return {
    /** Siguiente folio. Se pide dentro de la transacción que guarda el complemento: sin huecos. */
    async nextNumber(workshopId: string) {
      const [seq] = await db
        .insert(paymentComplementSequences)
        .values({ workshopId, lastNumber: 1 })
        .onConflictDoUpdate({ target: paymentComplementSequences.workshopId, set: { lastNumber: sql`${paymentComplementSequences.lastNumber} + 1` } })
        .returning({ n: paymentComplementSequences.lastNumber })
      return seq!.n
    },

    async insert(workshopId: string, data: ComplementAttempt & { number: number; orderId: string; paymentId: string }): Promise<ComplementData> {
      const [row] = await db
        .insert(paymentComplements)
        .values({ ...data, workshopId, status: 'pending' })
        .returning(columns)
      return row!
    },

    async get(workshopId: string, id: string): Promise<ComplementData | null> {
      const [row] = await db.select(columns).from(paymentComplements).where(mine(workshopId, id))
      return row ?? null
    },

    async getXml(workshopId: string, id: string) {
      const [row] = await db.select({ xml: paymentComplements.xml }).from(paymentComplements).where(mine(workshopId, id))
      return row?.xml ?? null
    },

    /** Igual que en las facturas: solo cambia si sigue en alguno de los estados `from`. */
    async change(workshopId: string, id: string, from: PaymentComplementRow['status'][], data: Partial<typeof paymentComplements.$inferInsert>): Promise<ComplementData | null> {
      const [row] = await db
        .update(paymentComplements)
        .set(data)
        .where(and(mine(workshopId, id), inArray(paymentComplements.status, from)))
        .returning(columns)
      return row ?? null
    },

    async listByOrders(workshopId: string, orderIds: string[]): Promise<ComplementData[]> {
      if (orderIds.length === 0) return []
      return db
        .select(columns)
        .from(paymentComplements)
        .where(and(eq(paymentComplements.workshopId, workshopId), inArray(paymentComplements.orderId, orderIds)))
        .orderBy(desc(paymentComplements.number))
    },

    /** El complemento que existe (o puede existir) ante el SAT de un cobro. */
    async liveOfPayment(workshopId: string, paymentId: string) {
      const [row] = await db
        .select({ number: paymentComplements.number })
        .from(paymentComplements)
        .where(and(eq(paymentComplements.workshopId, workshopId), eq(paymentComplements.paymentId, paymentId), live))
      return row ?? null
    },

    /** Timbrados en un mes (AAAA-MM), también los cancelados. */
    async listByMonth(workshopId: string, month: string): Promise<ComplementData[]> {
      return db
        .select(columns)
        .from(paymentComplements)
        .where(
          and(
            eq(paymentComplements.workshopId, workshopId),
            inArray(paymentComplements.status, ['valid', 'cancel_pending', 'cancelled']),
            sql`to_char(${paymentComplements.stampedAt} at time zone 'America/Mexico_City', 'YYYY-MM') = ${month}`,
          ),
        )
        .orderBy(desc(paymentComplements.number))
    },

    /** Órdenes con una factura "paga después" que todavía no se completa con complementos. */
    async ordersWithOpenInvoice(workshopId: string) {
      const paid = db
        .select({ invoiceId: paymentComplements.invoiceId, amount: sql<string>`sum(${paymentComplements.amount})`.as('paid_amount') })
        .from(paymentComplements)
        .where(and(eq(paymentComplements.workshopId, workshopId), live))
        .groupBy(paymentComplements.invoiceId)
        .as('paid')
      const rows = await db
        .select({ orderId: invoices.orderId })
        .from(invoices)
        .leftJoin(paid, eq(paid.invoiceId, invoices.id))
        .where(and(eq(invoices.workshopId, workshopId), eq(invoices.status, 'valid'), eq(invoices.paymentMethod, 'PPD'), sql`coalesce(${paid.amount}, 0) < ${invoices.total}`))
      return rows.map((r) => r.orderId)
    },
  }
}
export type ComplementsRepo = ReturnType<typeof createComplementsRepo>

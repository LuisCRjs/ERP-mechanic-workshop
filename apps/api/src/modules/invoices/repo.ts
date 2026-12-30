import { and, count, type DbConn, desc, eq, inArray, type InvoiceRow, invoices, invoiceSequences, or, sql } from '@erp/db'
import { type InvoicePaymentMethod, type InvoiceReceiver, LIVE_INVOICE_STATUSES, type PaymentForm } from '@erp/shared'

const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

/** Lo que se manda a timbrar; en un reintento reemplaza a lo anterior. */
export type InvoiceAttempt = {
  receiver: InvoiceReceiver
  paymentMethod: InvoicePaymentMethod
  paymentForm: PaymentForm
  showVehicle: boolean
  total: string
}

/** Todo menos el XML, que solo se lee para descargarlo o imprimirlo. */
const { xml: _xml, ...columns } = {
  id: invoices.id,
  workshopId: invoices.workshopId,
  number: invoices.number,
  orderId: invoices.orderId,
  customerId: invoices.customerId,
  status: invoices.status,
  receiver: invoices.receiver,
  paymentMethod: invoices.paymentMethod,
  paymentForm: invoices.paymentForm,
  showVehicle: invoices.showVehicle,
  total: invoices.total,
  providerId: invoices.providerId,
  test: invoices.test,
  uuid: invoices.uuid,
  xml: invoices.xml,
  error: invoices.error,
  attemptedAt: invoices.attemptedAt,
  stampedAt: invoices.stampedAt,
  createdById: invoices.createdById,
  createdAt: invoices.createdAt,
  cancelMotive: invoices.cancelMotive,
  cancelledAt: invoices.cancelledAt,
}
export type InvoiceData = Omit<InvoiceRow, 'xml' | 'updatedAt' | 'cancelledById'>

export function createInvoicesRepo(db: DbConn) {
  const mine = (workshopId: string, id: string) => and(eq(invoices.workshopId, workshopId), eq(invoices.id, id))

  return {
    /** Siguiente folio. Se pide dentro de la transacción que guarda la factura: sin huecos. */
    async nextNumber(workshopId: string) {
      const [seq] = await db
        .insert(invoiceSequences)
        .values({ workshopId, lastNumber: 1 })
        .onConflictDoUpdate({ target: invoiceSequences.workshopId, set: { lastNumber: sql`${invoiceSequences.lastNumber} + 1` } })
        .returning({ n: invoiceSequences.lastNumber })
      return seq!.n
    },

    async insert(workshopId: string, data: InvoiceAttempt & { number: number; orderId: string; customerId: string; createdById: string }): Promise<InvoiceData> {
      const [row] = await db
        .insert(invoices)
        .values({ ...data, workshopId, status: 'pending' })
        .returning(columns)
      return row!
    },

    async get(workshopId: string, id: string): Promise<InvoiceData | null> {
      const [row] = await db.select(columns).from(invoices).where(mine(workshopId, id))
      return row ?? null
    },

    async getXml(workshopId: string, id: string) {
      const [row] = await db.select({ xml: invoices.xml }).from(invoices).where(mine(workshopId, id))
      return row?.xml ?? null
    },

    async listByOrders(workshopId: string, orderIds: string[]): Promise<InvoiceData[]> {
      if (orderIds.length === 0) return []
      return db
        .select(columns)
        .from(invoices)
        .where(and(eq(invoices.workshopId, workshopId), inArray(invoices.orderId, orderIds)))
        .orderBy(desc(invoices.number))
    },

    /** La que no está cancelada, si hay (una por orden). */
    async current(workshopId: string, orderId: string): Promise<InvoiceData | null> {
      const [row] = await db
        .select(columns)
        .from(invoices)
        .where(and(eq(invoices.workshopId, workshopId), eq(invoices.orderId, orderId), sql`${invoices.status} <> 'cancelled'`))
      return row ?? null
    },

    /** Facturas vigentes o en proceso de esas órdenes. */
    async live(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return []
      return db
        .select({ id: invoices.id, number: invoices.number, status: invoices.status, orderId: invoices.orderId })
        .from(invoices)
        .where(and(eq(invoices.workshopId, workshopId), inArray(invoices.orderId, orderIds), inArray(invoices.status, [...LIVE_INVOICE_STATUSES])))
    },

    /**
     * Cambia la factura solo si sigue en alguno de los estados `from`: dos avisos
     * del mismo cambio no se aplican dos veces. Null si ya no estaba.
     */
    async change(workshopId: string, id: string, from: InvoiceRow['status'][], data: Partial<typeof invoices.$inferInsert>): Promise<InvoiceData | null> {
      const [row] = await db
        .update(invoices)
        .set(data)
        .where(and(mine(workshopId, id), inArray(invoices.status, from)))
        .returning(columns)
      return row ?? null
    },

    async search(workshopId: string, f: { month?: string; q?: string; number: number | null; limit: number; offset: number }) {
      const pattern = f.q ? `%${escapeLike(f.q)}%` : null
      const where = and(
        eq(invoices.workshopId, workshopId),
        // Solo las que existen ante el SAT: las que no se lograron se ven en su orden.
        inArray(invoices.status, ['valid', 'cancel_pending', 'cancelled']),
        f.month ? sql`to_char(${invoices.stampedAt} at time zone 'America/Mexico_City', 'YYYY-MM') = ${f.month}` : undefined,
        pattern
          ? or(
              f.number ? eq(invoices.number, f.number) : undefined,
              sql`${invoices.receiver}->>'rfc' ilike ${pattern}`,
              sql`unaccent(${invoices.receiver}->>'legalName') ilike unaccent(${pattern})`,
              sql`${invoices.uuid} ilike ${pattern}`,
            )
          : undefined,
      )
      const [items, [sums]] = await Promise.all([
        db.select(columns).from(invoices).where(where).orderBy(desc(invoices.number)).limit(f.limit).offset(f.offset),
        db
          .select({
            total: count(),
            amount: sql<string>`coalesce(sum(${invoices.total}) filter (where ${invoices.status} <> 'cancelled' and not ${invoices.test}), 0)::numeric(14,2)`,
          })
          .from(invoices)
          .where(where),
      ])
      return { items: items as InvoiceData[], total: sums?.total ?? 0, amount: sums?.amount ?? '0.00' }
    },
  }
}
export type InvoicesRepo = ReturnType<typeof createInvoicesRepo>

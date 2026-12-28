import { and, asc, type DbConn, eq, inArray, isNotNull, isNull, orderItems, orderPartRequests, or, serviceOrders } from '@erp/db'
import type { OrderStatus } from '@erp/shared'

type NewRequest = typeof orderPartRequests.$inferInsert
type RequestPatch = Partial<Omit<NewRequest, 'id' | 'workshopId' | 'orderId'>>

/** Órdenes que apartan piezas: aprobadas y sin terminar (en `quote`, solo si se están reautorizando). */
const ACTIVE: OrderStatus[] = ['quote', 'approved', 'in_progress']

export function createPartRequestsRepo(db: DbConn) {
  const active = and(isNotNull(serviceOrders.approvedAt), inArray(serviceOrders.status, ACTIVE))
  return {
    /** Refacciones del catálogo en las órdenes activas, de la primera aprobada a la última. */
    async activeItems(workshopId: string) {
      return db
        .select({ order: serviceOrders, item: orderItems })
        .from(orderItems)
        .innerJoin(serviceOrders, eq(serviceOrders.id, orderItems.orderId))
        .where(and(eq(serviceOrders.workshopId, workshopId), active, eq(orderItems.kind, 'part'), isNotNull(orderItems.partId)))
        .orderBy(asc(serviceOrders.approvedAt), asc(serviceOrders.number), asc(orderItems.position))
    },

    /**
     * Pedidos que todavía cuentan: en camino, los de órdenes activas, y los que
     * faltan de capturar, devolver o revisar su precio en cualquier orden.
     */
    async open(workshopId: string) {
      const r = orderPartRequests
      const rows = await db
        .select({ request: r, order: serviceOrders })
        .from(r)
        .innerJoin(serviceOrders, eq(serviceOrders.id, r.orderId))
        .where(
          and(
            eq(r.workshopId, workshopId),
            or(
              eq(r.status, 'ordered'),
              and(eq(r.status, 'arrived'), or(isNull(r.capturedAt), eq(r.priceReview, 'pending'), active)),
              and(eq(r.status, 'rejected'), or(isNull(r.resolution), and(eq(r.resolution, 'kept'), isNull(r.capturedAt)))),
            ),
          ),
        )
        .orderBy(asc(r.createdAt))
      return rows
    },

    async get(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(orderPartRequests)
        .where(and(eq(orderPartRequests.workshopId, workshopId), eq(orderPartRequests.id, id)))
      const [row] = await (lock ? query.for('update') : query)
      return row ?? null
    },

    /** Las que llegaron y siguen con la partida, para marcarlas como que no le quedan. */
    arrivedForItem(workshopId: string, orderItemId: string, partId: string) {
      return db
        .select()
        .from(orderPartRequests)
        .where(
          and(
            eq(orderPartRequests.workshopId, workshopId),
            eq(orderPartRequests.orderItemId, orderItemId),
            eq(orderPartRequests.partId, partId),
            eq(orderPartRequests.status, 'arrived'),
          ),
        )
        .for('update')
    },

    /** Sin capturar de un proveedor, para ligarlas a su entrada. */
    uncaptured(workshopId: string, supplierId: string, partIds: string[]) {
      if (partIds.length === 0) return Promise.resolve([])
      const r = orderPartRequests
      return db
        .select()
        .from(r)
        .where(
          and(
            eq(r.workshopId, workshopId),
            eq(r.supplierId, supplierId),
            inArray(r.partId, partIds),
            isNull(r.capturedAt),
            or(inArray(r.status, ['ordered', 'arrived']), and(eq(r.status, 'rejected'), or(isNull(r.resolution), eq(r.resolution, 'kept')))),
          ),
        )
        .orderBy(asc(r.createdAt))
        .for('update')
    },

    async insert(data: NewRequest) {
      const [row] = await db.insert(orderPartRequests).values(data).returning()
      return row!
    },

    async update(workshopId: string, id: string, patch: RequestPatch) {
      await db
        .update(orderPartRequests)
        .set(patch)
        .where(and(eq(orderPartRequests.workshopId, workshopId), eq(orderPartRequests.id, id)))
    },

    /** La entrada se canceló: las piezas siguen en el taller, pero su factura vuelve a faltar. */
    async uncapture(workshopId: string, receiptId: string) {
      await db
        .update(orderPartRequests)
        .set({ receiptId: null, capturedAt: null, unitCost: null, priceReview: null })
        .where(and(eq(orderPartRequests.workshopId, workshopId), eq(orderPartRequests.receiptId, receiptId)))
    },

    async quotedCosts(workshopId: string, itemIds: string[]) {
      if (itemIds.length === 0) return []
      return db
        .select({ id: orderItems.id, unitCost: orderItems.unitCost })
        .from(orderItems)
        .where(and(eq(orderItems.workshopId, workshopId), inArray(orderItems.id, itemIds)))
    },
  }
}

export type PartRequestsRepo = ReturnType<typeof createPartRequestsRepo>

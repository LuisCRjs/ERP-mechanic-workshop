import { and, asc, type DbConn, desc, eq, inArray, isNull, ne, orderInspection, orderItemDrafts, orderItems, orderPhotos, orderWorkSessions, serviceOrders, sql } from '@erp/db'
import { type InspectionInput, type PhotoStage, STOCK_ISSUED_STATUSES, type WorkStop } from '@erp/shared'

export function createWorkRepo(db: DbConn) {
  const s = orderWorkSessions
  return {
    /** Un mecánico trabaja en una sola orden: dos inicios simultáneos esperan su turno. */
    async lockMechanic(mechanicId: string) {
      await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${mechanicId}, 0))`)
    },

    async openByMechanic(workshopId: string, mechanicId: string) {
      const [row] = await db.select().from(s).where(and(eq(s.workshopId, workshopId), eq(s.mechanicId, mechanicId), isNull(s.endedAt)))
      return row ?? null
    },

    async openByOrder(workshopId: string, orderId: string) {
      const [row] = await db.select().from(s).where(and(eq(s.workshopId, workshopId), eq(s.orderId, orderId), isNull(s.endedAt)))
      return row ?? null
    },

    async start(workshopId: string, orderId: string, mechanicId: string) {
      await db.insert(s).values({ workshopId, orderId, mechanicId })
    },

    async stop(id: string, end: { endedAt: Date; endReason: WorkStop; note: string | null }) {
      await db.update(s).set(end).where(and(eq(s.id, id), isNull(s.endedAt)))
    },

    sessions(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(s)
        .where(and(eq(s.workshopId, workshopId), inArray(s.orderId, orderIds)))
        .orderBy(asc(s.startedAt))
    },

    async setItemDone(workshopId: string, orderId: string, itemId: string, doneAt: Date | null) {
      await db
        .update(orderItems)
        .set({ doneAt })
        .where(and(eq(orderItems.workshopId, workshopId), eq(orderItems.orderId, orderId), eq(orderItems.id, itemId)))
    },

    laborItems(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return Promise.resolve([])
      return db
        .select({ id: orderItems.id, orderId: orderItems.orderId, description: orderItems.description, doneAt: orderItems.doneAt })
        .from(orderItems)
        .where(and(eq(orderItems.workshopId, workshopId), inArray(orderItems.orderId, orderIds), eq(orderItems.kind, 'labor')))
        .orderBy(asc(orderItems.position))
    },

    inspection(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(orderInspection)
        .where(and(eq(orderInspection.workshopId, workshopId), inArray(orderInspection.orderId, orderIds)))
    },

    async setInspection(workshopId: string, orderId: string, point: string, { result, note }: InspectionInput) {
      if (!result) {
        await db
          .delete(orderInspection)
          .where(and(eq(orderInspection.workshopId, workshopId), eq(orderInspection.orderId, orderId), eq(orderInspection.point, point)))
        return
      }
      await db
        .insert(orderInspection)
        .values({ workshopId, orderId, point, result, note })
        .onConflictDoUpdate({ target: [orderInspection.orderId, orderInspection.point], set: { result, note } })
    },

    photos(workshopId: string, orderId: string) {
      return db
        .select()
        .from(orderPhotos)
        .where(and(eq(orderPhotos.workshopId, workshopId), eq(orderPhotos.orderId, orderId)))
        .orderBy(asc(orderPhotos.createdAt))
    },

    async photo(workshopId: string, orderId: string, id: string) {
      const [row] = await db
        .select()
        .from(orderPhotos)
        .where(and(eq(orderPhotos.workshopId, workshopId), eq(orderPhotos.orderId, orderId), eq(orderPhotos.id, id)))
      return row ?? null
    },

    async addPhoto(data: { workshopId: string; orderId: string; authorId: string; stage: PhotoStage; storageKey: string; mimeType: string }) {
      await db.insert(orderPhotos).values(data)
    },

    async deletePhoto(workshopId: string, id: string) {
      await db.delete(orderPhotos).where(and(eq(orderPhotos.workshopId, workshopId), eq(orderPhotos.id, id)))
    },

    /** Pedidos del mecánico que no son partida todavía: pendientes y descartados. */
    drafts(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(orderItemDrafts)
        .where(and(eq(orderItemDrafts.workshopId, workshopId), inArray(orderItemDrafts.orderId, orderIds), isNull(orderItemDrafts.orderItemId)))
        .orderBy(asc(orderItemDrafts.createdAt), asc(orderItemDrafts.description))
    },

    async draft(workshopId: string, orderId: string, id: string) {
      const [row] = await db
        .select()
        .from(orderItemDrafts)
        .where(and(eq(orderItemDrafts.workshopId, workshopId), eq(orderItemDrafts.orderId, orderId), eq(orderItemDrafts.id, id)))
      return row ?? null
    },

    async addDrafts(rows: (typeof orderItemDrafts.$inferInsert)[]) {
      await db.insert(orderItemDrafts).values(rows)
    },

    async setDraft(workshopId: string, id: string, patch: { orderItemId: string } | { dismissReason: string }) {
      await db.update(orderItemDrafts).set(patch).where(and(eq(orderItemDrafts.workshopId, workshopId), eq(orderItemDrafts.id, id)))
    },

    async deleteDraft(workshopId: string, id: string) {
      await db.delete(orderItemDrafts).where(and(eq(orderItemDrafts.workshopId, workshopId), eq(orderItemDrafts.id, id)))
    },

    /** Visitas terminadas del vehículo, de la más reciente a la más antigua. */
    visits(workshopId: string, vehicleId: string, excludeOrderId: string) {
      return db
        .select()
        .from(serviceOrders)
        .where(
          and(
            eq(serviceOrders.workshopId, workshopId),
            eq(serviceOrders.vehicleId, vehicleId),
            ne(serviceOrders.id, excludeOrderId),
            inArray(serviceOrders.status, [...STOCK_ISSUED_STATUSES]),
          ),
        )
        .orderBy(desc(serviceOrders.number))
        .limit(20)
    },

    itemsOf(workshopId: string, orderIds: string[]) {
      if (orderIds.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.workshopId, workshopId), inArray(orderItems.orderId, orderIds)))
        .orderBy(asc(orderItems.position))
    },
  }
}

export type WorkRepo = ReturnType<typeof createWorkRepo>

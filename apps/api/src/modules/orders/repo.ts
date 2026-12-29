import { and, asc, count, type DbConn, desc, eq, inArray, notInArray, orderItems, orderNotes, orderSequences, or, serviceOrders, sql } from '@erp/db'
import {
  CLOSED_ORDER_STATUSES,
  type OrderDiscountInput,
  type OrderItemInput,
  type OrderReceptionInput,
  type OrderStatus,
  STOCK_ISSUED_STATUSES,
  type UpdateOrderInput,
} from '@erp/shared'

export type OrderFilters = {
  status?: OrderStatus
  vehicleId?: string
  customerId?: string
  /**
   * Búsqueda de texto ya resuelta: la orden debe tener este folio, o alguno de
   * estos vehículos o clientes. Si viene y todo está vacío, no hay resultados.
   */
  match?: { number: number | null; vehicleIds: string[]; customerIds: string[] }
}

function filterOf(workshopId: string, { status, vehicleId, customerId, match }: OrderFilters) {
  return and(
    eq(serviceOrders.workshopId, workshopId),
    status ? eq(serviceOrders.status, status) : undefined,
    vehicleId ? eq(serviceOrders.vehicleId, vehicleId) : undefined,
    customerId ? eq(serviceOrders.customerId, customerId) : undefined,
    match
      ? (or(
          match.number !== null ? eq(serviceOrders.number, match.number) : undefined,
          match.vehicleIds.length ? inArray(serviceOrders.vehicleId, match.vehicleIds) : undefined,
          match.customerIds.length ? inArray(serviceOrders.customerId, match.customerIds) : undefined,
        ) ?? sql`false`)
      : undefined,
  )
}

export function createOrdersRepo(db: DbConn) {
  return {
    async search(workshopId: string, filters: OrderFilters & { limit: number; offset: number }) {
      const filter = filterOf(workshopId, filters)
      const [items, [total]] = await Promise.all([
        db
          .select()
          .from(serviceOrders)
          .where(filter)
          .orderBy(desc(serviceOrders.number))
          .limit(filters.limit)
          .offset(filters.offset),
        db.select({ n: count() }).from(serviceOrders).where(filter),
      ])
      return { items, total: total?.n ?? 0 }
    },

    /**
     * `lock` bloquea la fila hasta que termine la transacción (`for update`): así
     * dos cambios a la misma orden no se pisan y la bitácora registra el antes real.
     */
    async get(workshopId: string, id: string, { lock = false } = {}) {
      const query = db
        .select()
        .from(serviceOrders)
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
      const [row] = await (lock ? query.for('update') : query)
      return row ?? null
    },

    async setStatus(
      workshopId: string,
      id: string,
      patch: {
        status: OrderStatus
        statusBeforeCancel: OrderStatus | null
        cancelReason: string | null
        deliveredAt: Date | null
        approvedAt: Date | null
      },
    ) {
      const [row] = await db
        .update(serviceOrders)
        // Otro estado es otro pendiente: empieza a contar de cero y sin nadie que lo atienda.
        .set({ ...patch, statusChangedAt: new Date(), quoteSentAt: null, takenById: null })
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
        .returning()
      return row ?? null
    },

    /** Guarda el total de la cotización (se recalcula al cambiar partidas o descuento). */
    async setTotal(workshopId: string, id: string, total: string) {
      const [row] = await db
        .update(serviceOrders)
        .set({ total })
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
        .returning()
      return row ?? null
    },

    /** Entregadas con total mayor que cero: las que pueden tener saldo por cobrar. */
    deliveredWithTotal(workshopId: string) {
      return db
        .select({ id: serviceOrders.id, status: serviceOrders.status, total: serviceOrders.total })
        .from(serviceOrders)
        .where(
          and(
            eq(serviceOrders.workshopId, workshopId),
            eq(serviceOrders.status, 'delivered'),
            sql`${serviceOrders.total} > 0`,
          ),
        )
    },

    /** Terminadas o entregadas en las que el cliente quiere factura, la tenga o no. */
    async wantingInvoice(workshopId: string) {
      const rows = await db
        .select({ id: serviceOrders.id })
        .from(serviceOrders)
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.wantsInvoice, true), inArray(serviceOrders.status, [...STOCK_ISSUED_STATUSES])))
      return rows.map((r) => r.id)
    },

    async setWantsInvoice(workshopId: string, id: string, wantsInvoice: boolean) {
      await db
        .update(serviceOrders)
        .set({ wantsInvoice })
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
    },

    async lastWantsInvoice(workshopId: string, customerId: string, exceptId: string) {
      const [row] = await db
        .select({ wants: serviceOrders.wantsInvoice })
        .from(serviceOrders)
        .where(
          and(
            eq(serviceOrders.workshopId, workshopId),
            eq(serviceOrders.customerId, customerId),
            sql`${serviceOrders.wantsInvoice} is not null`,
            sql`${serviceOrders.id} <> ${exceptId}`,
          ),
        )
        .orderBy(desc(serviceOrders.number))
        .limit(1)
      return row?.wants ?? null
    },

    getMany(workshopId: string, ids: string[]) {
      if (ids.length === 0) return Promise.resolve([])
      return db
        .select()
        .from(serviceOrders)
        .where(and(eq(serviceOrders.workshopId, workshopId), inArray(serviceOrders.id, ids)))
    },

    async getItem(workshopId: string, orderId: string, itemId: string) {
      const [row] = await db
        .select()
        .from(orderItems)
        .where(
          and(eq(orderItems.workshopId, workshopId), eq(orderItems.orderId, orderId), eq(orderItems.id, itemId)),
        )
      return row ?? null
    },

    /**
     * Toma el siguiente folio y crea la orden en una sola transacción: si algo
     * falla, el folio no se consume. El upsert bloquea la fila del contador, así
     * que dos recepciones simultáneas no reciben el mismo número.
     */
    async create(
      workshopId: string,
      data: OrderReceptionInput & { vehicleId: string; customerId: string; receivedById: string },
    ) {
      return db.transaction(async (tx) => {
        const [seq] = await tx
          .insert(orderSequences)
          .values({ workshopId, lastNumber: 1 })
          .onConflictDoUpdate({
            target: orderSequences.workshopId,
            set: { lastNumber: sql`${orderSequences.lastNumber} + 1` },
          })
          .returning({ number: orderSequences.lastNumber })
        const [row] = await tx
          .insert(serviceOrders)
          .values({ ...data, workshopId, number: seq!.number, status: 'reception' })
          .returning()
        return row!
      })
    },

    async update(workshopId: string, id: string, data: UpdateOrderInput) {
      const [row] = await db
        .update(serviceOrders)
        .set(data)
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
        .returning()
      return row ?? null
    },

    async setPending(workshopId: string, id: string, patch: { quoteSentAt?: Date | null; takenById: string | null }) {
      const [row] = await db
        .update(serviceOrders)
        .set(patch)
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
        .returning()
      return row ?? null
    },

    listByStatus(workshopId: string, statuses: OrderStatus[]) {
      return db
        .select()
        .from(serviceOrders)
        .where(and(eq(serviceOrders.workshopId, workshopId), inArray(serviceOrders.status, statuses)))
    },

    async setMechanic(workshopId: string, id: string, mechanicId: string | null) {
      const [row] = await db
        .update(serviceOrders)
        .set({ mechanicId })
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
        .returning()
      return row ?? null
    },

    async setDiagnosis(workshopId: string, id: string, diagnosis: string | null) {
      const [row] = await db
        .update(serviceOrders)
        .set({ diagnosis })
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
        .returning()
      return row ?? null
    },

    /** Órdenes abiertas de un mecánico, de la más antigua a la más reciente. */
    listOpenByMechanic(workshopId: string, mechanicId: string) {
      return db
        .select()
        .from(serviceOrders)
        .where(
          and(
            eq(serviceOrders.workshopId, workshopId),
            eq(serviceOrders.mechanicId, mechanicId),
            notInArray(serviceOrders.status, [...CLOSED_ORDER_STATUSES]),
          ),
        )
        .orderBy(asc(serviceOrders.number))
    },

    async addNote(workshopId: string, orderId: string, authorId: string, text: string) {
      await db.insert(orderNotes).values({ workshopId, orderId, authorId, text })
    },

    /** Avances de la orden, del más reciente al más antiguo. */
    listNotes(workshopId: string, orderId: string) {
      return db
        .select()
        .from(orderNotes)
        .where(and(eq(orderNotes.workshopId, workshopId), eq(orderNotes.orderId, orderId)))
        .orderBy(desc(orderNotes.createdAt))
    },

    async setDiscount(workshopId: string, id: string, discount: OrderDiscountInput) {
      const [row] = await db
        .update(serviceOrders)
        .set(
          discount.type === 'none'
            ? { discountType: null, discountValue: '0' }
            : { discountType: discount.type, discountValue: discount.value },
        )
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
        .returning()
      return row ?? null
    },

    /**
     * Refacciones del catálogo que se le pusieron antes al vehículo (sin
     * órdenes canceladas ni la orden actual): la más reciente de cada una.
     */
    vehiclePartHistory(workshopId: string, vehicleId: string, excludeOrderId?: string) {
      return db
        .selectDistinctOn([orderItems.partId], {
          partId: sql<string>`${orderItems.partId}`,
          description: orderItems.description,
          quantity: orderItems.quantity,
          orderId: serviceOrders.id,
          orderNumber: serviceOrders.number,
          date: serviceOrders.createdAt,
        })
        .from(orderItems)
        .innerJoin(serviceOrders, eq(serviceOrders.id, orderItems.orderId))
        .where(
          and(
            eq(orderItems.workshopId, workshopId),
            eq(serviceOrders.vehicleId, vehicleId),
            sql`${orderItems.partId} is not null`,
            sql`${serviceOrders.status} <> 'cancelled'`,
            excludeOrderId ? sql`${serviceOrders.id} <> ${excludeOrderId}` : undefined,
          ),
        )
        .orderBy(orderItems.partId, desc(serviceOrders.createdAt))
    },

    /** Folios de varias órdenes. */
    numbers(workshopId: string, ids: string[]) {
      if (ids.length === 0) return Promise.resolve([])
      return db
        .select({ id: serviceOrders.id, number: serviceOrders.number })
        .from(serviceOrders)
        .where(and(eq(serviceOrders.workshopId, workshopId), inArray(serviceOrders.id, ids)))
    },

    /**
     * Refacciones del catálogo en órdenes terminadas o entregadas de esos
     * vehículos: una fila por refacción, orden y vehículo.
     */
    partUsage(workshopId: string, vehicleIds: string[]) {
      if (vehicleIds.length === 0) return Promise.resolve([])
      return db
        .selectDistinct({ partId: sql<string>`${orderItems.partId}`, orderId: serviceOrders.id, vehicleId: serviceOrders.vehicleId })
        .from(orderItems)
        .innerJoin(serviceOrders, eq(serviceOrders.id, orderItems.orderId))
        .where(
          and(
            eq(orderItems.workshopId, workshopId),
            inArray(serviceOrders.vehicleId, vehicleIds),
            inArray(serviceOrders.status, [...STOCK_ISSUED_STATUSES]),
            sql`${orderItems.partId} is not null`,
          ),
        )
    },

    listItems(workshopId: string, orderId: string) {
      return db
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.workshopId, workshopId), eq(orderItems.orderId, orderId)))
        .orderBy(asc(orderItems.position), asc(orderItems.createdAt))
    },

    /** Agrega la partida al final de la cotización. */
    async addItem(workshopId: string, orderId: string, data: OrderItemInput & { unitCost: string | null }) {
      const next = db
        .select({ n: sql<number>`coalesce(max(${orderItems.position}), 0) + 1` })
        .from(orderItems)
        .where(and(eq(orderItems.workshopId, workshopId), eq(orderItems.orderId, orderId)))
      const [row] = await db
        .insert(orderItems)
        .values({ ...data, workshopId, orderId, position: sql`(${next})` })
        .returning()
      return row!
    },

    async updateItem(workshopId: string, orderId: string, itemId: string, data: OrderItemInput & { unitCost: string | null }) {
      const [row] = await db
        .update(orderItems)
        .set(data)
        .where(
          and(eq(orderItems.workshopId, workshopId), eq(orderItems.orderId, orderId), eq(orderItems.id, itemId)),
        )
        .returning()
      return row ?? null
    },

    async deleteItem(workshopId: string, orderId: string, itemId: string) {
      const [row] = await db
        .delete(orderItems)
        .where(
          and(eq(orderItems.workshopId, workshopId), eq(orderItems.orderId, orderId), eq(orderItems.id, itemId)),
        )
        .returning()
      return row ?? null
    },
  }
}

export type OrdersRepo = ReturnType<typeof createOrdersRepo>

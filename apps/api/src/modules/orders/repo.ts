import { and, count, type DbConn, desc, eq, inArray, orderSequences, or, serviceOrders, sql } from '@erp/db'
import type { OrderReceptionInput, OrderStatus, UpdateOrderInput } from '@erp/shared'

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

    async get(workshopId: string, id: string) {
      const [row] = await db
        .select()
        .from(serviceOrders)
        .where(and(eq(serviceOrders.workshopId, workshopId), eq(serviceOrders.id, id)))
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
  }
}

export type OrdersRepo = ReturnType<typeof createOrdersRepo>

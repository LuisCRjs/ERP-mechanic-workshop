import type { OrderItemRow, ServiceOrderRow } from '@erp/db'
import {
  canDeliverWithBalance,
  type ChangeOrderStatusInput,
  computeTotals,
  formatMoney,
  orderBalance,
  toHundredths,
  diffFields,
  type DiscountSnapshot,
  type ItemSnapshot,
  ORDER_AUDIT_ENTITY,
  ORDER_STATUS_LABELS,
  type OrderEvent,
  type OrderEventData,
  orderHistorySchema,
  statusChanges,
  type CreateOrderInput,
  itemAmounts,
  type OrderDetail,
  type OrderDiscountInput,
  type OrderItem,
  type OrderItemInput,
  type Quote,
  isOrderEditable,
  isQuoteEditable,
  type Order,
  type OrderStockLine,
  type PartUsage,
  type StockLineSnapshot,
  stockEffect,
  ORDERS_PER_PAGE,
  parseOrderNumber,
  type SearchOrdersInput,
  type UpdateOrderInput,
  type VehicleChoice,
  type VehiclePartHistory,
} from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { CustomersService } from '../customers/service.ts'
import { fromThousandths, type OrderStock, type OrderStockMove, toThousandths } from '../inventory/service.ts'
import type { BillableOrder, OrderBilling, OrderPaymentsLookup } from '../payments/service.ts'
import type { UsersService } from '../users/service.ts'
import type { VehiclesService } from '../vehicles/service.ts'
import type { WorkshopsService } from '../workshops/service.ts'
import { renderQuotePdf } from './quote-pdf.ts'
import type { OrdersRepo } from './repo.ts'

/** Con filtro por vehículo o cliente se muestra todo su historial en una sola página. */
const HISTORY_LIMIT = 200
/** Máximo de vehículos/clientes que una búsqueda de texto considera. */
const MATCH_LIMIT = 500

/**
 * Servicios que participan en un cambio a la orden, ligados a una misma conexión:
 * la recepción (cliente y vehículo nuevos) y la bitácora se guardan con la orden.
 */
export type OrderUnit = {
  repo: OrdersRepo
  customers: CustomersService
  vehicles: VehiclesService
  audit: AuditService
  /** Almacén (módulo `inventory`): las salidas se guardan con el cambio de estado. */
  stock: OrderStock
  /** Cobros (módulo `payments`): el saldo para entregar se lee con la orden bloqueada. */
  payments: OrderPaymentsLookup
}

/** Catálogos de otros módulos, para validar las partidas. */
export type OrderCatalog = {
  parts: (actor: SessionUser, ids: string[]) => Promise<{ id: string; active: boolean }[]>
  services: (actor: SessionUser, ids: string[]) => Promise<{ id: string; active: boolean }[]>
}

type Deps = OrderUnit & {
  users: UsersService
  workshops: WorkshopsService
  catalog: OrderCatalog
  /** Corre `fn` con servicios ligados a una transacción: o se guarda todo o nada. */
  inTransaction: <T>(fn: (unit: OrderUnit) => Promise<T>) => Promise<T>
}

/** Campos de recepción que se comparan para la bitácora. */
const RECEPTION_FIELDS = ['mileage', 'fuelLevel', 'reason', 'belongings', 'otherBelongings', 'damageNotes'] as const
const ITEM_FIELDS = ['kind', 'laborMode', 'description', 'quantity', 'unitPrice', 'discountPercent'] as const

const itemSnapshot = (r: OrderItemRow): ItemSnapshot => ({
  kind: r.kind,
  laborMode: r.laborMode,
  description: r.description,
  quantity: r.quantity,
  unitPrice: r.unitPrice,
  discountPercent: r.discountPercent,
})

const discountSnapshot = (r: ServiceOrderRow): DiscountSnapshot =>
  r.discountType ? { type: r.discountType, value: r.discountValue } : { type: 'none' }

/** Registra un evento de la orden en la bitácora (con la conexión de la unidad: misma transacción). */
const logEvent = (unit: OrderUnit, actor: SessionUser, orderId: string, event: OrderEventData) =>
  unit.audit.record(actor, { entityType: ORDER_AUDIT_ENTITY, entityId: orderId, ...event })

/** Reubica los errores por campo de otro módulo bajo la ruta del formulario de recepción. */
function moveFields(err: unknown, rename: (field: string) => string): never {
  if (err instanceof BusinessError && err.fields) {
    throw new BusinessError(
      err.status,
      err.message,
      Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [rename(k), v])),
    )
  }
  throw err
}

function toItem(r: OrderItemRow): OrderItem {
  return {
    id: r.id,
    kind: r.kind,
    laborMode: r.laborMode,
    partId: r.partId,
    serviceId: r.serviceId,
    description: r.description,
    quantity: r.quantity,
    unitPrice: r.unitPrice,
    discountPercent: r.discountPercent,
    ...itemAmounts(r),
  }
}

function toQuote(order: ServiceOrderRow, items: OrderItemRow[]): Quote {
  const discount: OrderDiscountInput = order.discountType
    ? { type: order.discountType, value: order.discountValue }
    : { type: 'none' }
  return { items: items.map(toItem), discount, totals: computeTotals(items, discount) }
}

/** Da de alta (si hace falta) el dueño y el vehículo; devuelve el vehículo de la orden. */
async function resolveVehicle(actor: SessionUser, choice: VehicleChoice, { customers, vehicles }: OrderUnit) {
  if (choice.mode === 'existing') {
    return vehicles.get(actor, choice.id).catch((err: unknown) => {
      if (err instanceof BusinessError && err.status === 404) {
        throw new BusinessError(400, 'Vehículo no encontrado', { vehicle: ['Vehículo no encontrado'] })
      }
      throw err
    })
  }
  const { owner, ...data } = choice.data
  const customerId =
    owner.mode === 'existing'
      ? owner.id
      : (
          await customers
            .create(actor, owner.data)
            .catch((err: unknown) => moveFields(err, (f) => `vehicle.data.owner.data.${f}`))
        ).id
  return vehicles
    .create(actor, { ...data, customerId })
    .catch((err: unknown) =>
      moveFields(err, (f) => (f === 'customerId' ? 'vehicle.data.owner.id' : `vehicle.data.${f}`)),
    )
}

/**
 * Las órdenes guardan ids de cliente, vehículo y usuario; los datos para mostrarlos
 * se piden a los servicios de esos módulos (este módulo no lee sus tablas).
 */
export function createOrdersService({
  repo,
  customers,
  vehicles,
  audit,
  stock,
  payments,
  users,
  workshops,
  catalog,
  inTransaction,
}: Deps) {
  /**
   * La refacción o el servicio de la partida deben existir. Si se eligió uno
   * nuevo (no el que ya tenía la partida), además debe estar activo.
   */
  async function checkCatalog(actor: SessionUser, data: OrderItemInput, before: OrderItemRow | null) {
    const checks = [
      { id: data.partId, previous: before?.partId, field: 'partId', find: catalog.parts, missing: 'Refacción no encontrada', inactive: 'La refacción está inactiva' },
      { id: data.serviceId, previous: before?.serviceId, field: 'serviceId', find: catalog.services, missing: 'Servicio no encontrado', inactive: 'El servicio está inactivo' },
    ]
    for (const c of checks) {
      if (!c.id) continue
      const [found] = await c.find(actor, [c.id])
      const message = !found ? c.missing : !found.active && c.id !== c.previous ? c.inactive : null
      if (message) throw new BusinessError(400, message, { [c.field]: [message] })
    }
  }

  async function toOrders(actor: SessionUser, rows: ServiceOrderRow[]): Promise<Order[]> {
    if (rows.length === 0) return []
    const [cs, vs, us, sums] = await Promise.all([
      customers.getMany(actor, rows.map((r) => r.customerId)),
      vehicles.getMany(actor, rows.map((r) => r.vehicleId)),
      users.getNames(actor, rows.map((r) => r.receivedById)),
      payments.sums(actor, rows.map((r) => r.id)),
    ])
    const customerById = new Map(cs.map((c) => [c.id, c]))
    const vehicleById = new Map(vs.map((v) => [v.id, v]))
    const userById = new Map(us.map((u) => [u.id, u]))
    return rows.map((r) => {
      const c = customerById.get(r.customerId)!
      const v = vehicleById.get(r.vehicleId)!
      const u = userById.get(r.receivedById)!
      return {
        id: r.id,
        number: r.number,
        status: r.status,
        statusBeforeCancel: r.statusBeforeCancel,
        cancelReason: r.cancelReason,
        customerId: r.customerId,
        customer: { id: c.id, name: c.name, phone: c.phone },
        vehicleId: r.vehicleId,
        vehicle: { id: v.id, make: v.make, model: v.model, year: v.year, plates: v.plates, vin: v.vin },
        mileage: r.mileage,
        fuelLevel: r.fuelLevel,
        reason: r.reason,
        belongings: r.belongings,
        otherBelongings: r.otherBelongings,
        damageNotes: r.damageNotes,
        receivedBy: { id: u.id, name: u.name },
        total: r.total,
        balance: orderBalance(r, sums.get(r.id)!).balance,
        deliveredAt: r.deliveredAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }
    })
  }

  async function getRow(actor: SessionUser, id: string) {
    const row = await repo.get(actor.workshopId, id)
    if (!row) throw notFound('Orden')
    return row
  }

  /** La orden con su cotización. */
  async function toDetail(actor: SessionUser, row: ServiceOrderRow): Promise<OrderDetail> {
    const [[order], items] = await Promise.all([toOrders(actor, [row]), repo.listItems(actor.workshopId, row.id)])
    return { ...order!, quote: toQuote(row, items) }
  }

  /**
   * Modifica una orden abierta dentro de una transacción: bloquea la fila, corre
   * `fn` (que hace el cambio y lo registra en la bitácora) y devuelve el detalle.
   */
  async function mutate(
    actor: SessionUser,
    id: string,
    fn: (unit: OrderUnit, row: ServiceOrderRow) => Promise<ServiceOrderRow>,
    { quote = false } = {},
  ) {
    const row = await inTransaction(async (unit) => {
      const current = await unit.repo.get(actor.workshopId, id, { lock: true })
      if (!current) throw notFound('Orden')
      if (!isOrderEditable(current.status)) {
        throw new BusinessError(409, 'La orden ya está cerrada y no se puede editar')
      }
      if (quote && !isQuoteEditable(current.status)) {
        throw new BusinessError(
          409,
          'La orden está terminada y sus refacciones ya salieron del almacén: regrésala a En proceso para cambiar la cotización',
        )
      }
      const after = await fn(unit, current)
      if (!quote) return after
      // El total guardado sigue a la cotización, en la misma transacción.
      const { total } = toQuote(after, await unit.repo.listItems(actor.workshopId, id)).totals
      return total === after.total ? after : (await unit.repo.setTotal(actor.workshopId, id, total))!
    })
    return toDetail(actor, row)
  }

  /** Partidas, descuento: solo mientras la orden no esté terminada. */
  const mutateQuote = (actor: SessionUser, id: string, fn: (unit: OrderUnit, row: ServiceOrderRow) => Promise<ServiceOrderRow>) =>
    mutate(actor, id, fn, { quote: true })

  /**
   * Deja el almacén como corresponde al nuevo estado, comparando lo que debe
   * haber salido por cada partida con lo que ya salió:
   * - `issue`: sale todo lo que falte (también al reabrir una cancelada).
   * - `return`: regresa todo lo que salió.
   * - `ask`: regresan solo las partidas de `returnItemIds`; lo demás se queda como salida.
   * Devuelve lo que salió y lo que regresó, para la bitácora.
   */
  async function syncStock(
    unit: OrderUnit,
    actor: SessionUser,
    orderId: string,
    effect: 'issue' | 'return' | 'ask',
    returnItemIds: string[] = [],
  ) {
    const items = (await unit.repo.listItems(actor.workshopId, orderId)).filter((i) => i.kind === 'part' && i.partId)
    const issued = await unit.stock.issued(actor, orderId)
    const toReturn = new Set(returnItemIds)
    if (effect === 'ask') {
      const known = new Set(issued.filter((r) => toThousandths(r.issued) > 0).map((r) => r.orderItemId))
      if (returnItemIds.some((itemId) => !known.has(itemId))) {
        throw new BusinessError(400, 'Esa partida no tiene piezas que regresar al almacén', {
          returnItemIds: ['Esa partida no tiene piezas que regresar al almacén'],
        })
      }
    }
    const key = (itemId: string, partId: string) => `${itemId}:${partId}`
    const current = new Map(issued.map((r) => [key(r.orderItemId, r.partId), toThousandths(r.issued)]))
    const description = new Map(items.map((i) => [i.id, i.description]))
    // Lo que debe haber salido por partida y refacción; lo que no aparece, debe regresar.
    const target = new Map<string, { itemId: string; partId: string; n: number }>()
    for (const r of issued) {
      const n = toThousandths(r.issued)
      const keep = effect === 'ask' && !toReturn.has(r.orderItemId)
      target.set(key(r.orderItemId, r.partId), { itemId: r.orderItemId, partId: r.partId, n: keep ? n : 0 })
    }
    if (effect === 'issue') {
      for (const i of items) target.set(key(i.id, i.partId!), { itemId: i.id, partId: i.partId!, n: toThousandths(i.quantity) })
    }
    const moves: OrderStockMove[] = []
    const out: StockLineSnapshot[] = []
    const returned: StockLineSnapshot[] = []
    for (const [k, t] of target) {
      const delta = t.n - (current.get(k) ?? 0)
      if (delta === 0) continue
      moves.push({ itemId: t.itemId, partId: t.partId, quantity: fromThousandths(delta) })
      const line = { description: description.get(t.itemId) ?? 'Partida eliminada', quantity: fromThousandths(Math.abs(delta)) }
      ;(delta > 0 ? out : returned).push(line)
    }
    await unit.stock.move(actor, orderId, moves)
    return out.length || returned.length ? { out, returned } : null
  }

  /**
   * Al entregar: si el cliente todavía debe, solo el Administrador la entrega
   * (a crédito) y con motivo. Devuelve lo que quedó a deber, para la bitácora.
   * La orden ya está bloqueada: un cobro simultáneo espera a que esto termine.
   */
  async function deliveryBalance(unit: OrderUnit, actor: SessionUser, order: ServiceOrderRow, reason: string | null) {
    const sums = (await unit.payments.sums(actor, [order.id])).get(order.id)!
    const { balance } = orderBalance({ status: 'delivered', total: order.total }, sums)
    if (toHundredths(balance) <= 0) return null
    if (!canDeliverWithBalance(actor.role)) {
      throw new BusinessError(
        403,
        `La orden tiene saldo pendiente de ${formatMoney(balance)}: regístralo como cobro o pide al Administrador que la entregue a crédito`,
      )
    }
    if (!reason) {
      throw new BusinessError(400, 'Escribe el motivo para entregar con saldo pendiente', {
        reason: ['Escribe el motivo para entregar con saldo pendiente'],
      })
    }
    return balance
  }

  return {
    async search(actor: SessionUser, { q, status, page = 1, vehicleId, customerId }: SearchOrdersInput) {
      const perPage = vehicleId || customerId ? HISTORY_LIMIT : ORDERS_PER_PAGE
      let match
      if (q) {
        const [vehicleIds, customerIds] = await Promise.all([
          vehicles.searchIds(actor, q, MATCH_LIMIT),
          customers.searchIds(actor, q, MATCH_LIMIT),
        ])
        match = { number: parseOrderNumber(q), vehicleIds, customerIds }
      }
      const { items, total } = await repo.search(actor.workshopId, {
        status,
        vehicleId,
        customerId,
        match,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      return { items: await toOrders(actor, items), total, page, perPage }
    },

    async get(actor: SessionUser, id: string) {
      return toDetail(actor, await getRow(actor, id))
    },

    /** Lo que se le puso antes al vehículo de la orden, del más reciente al más antiguo. */
    async vehicleHistory(actor: SessionUser, id: string): Promise<VehiclePartHistory[]> {
      const order = await getRow(actor, id)
      const rows = await repo.vehiclePartHistory(actor.workshopId, order.vehicleId, id)
      return rows.sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 20)
    },

    /**
     * Refacciones del catálogo en la orden: cuánto lleva, cuánto ha salido del
     * almacén y la existencia actual. Para confirmar la salida al terminar y
     * elegir qué regresa al cancelar una terminada.
     */
    async stock(actor: SessionUser, id: string): Promise<OrderStockLine[]> {
      await getRow(actor, id)
      const items = (await repo.listItems(actor.workshopId, id)).filter((i) => i.kind === 'part' && i.partId)
      const [issued, parts] = await Promise.all([
        stock.issued(actor, id),
        stock.stockOf(actor, items.map((i) => i.partId!)),
      ])
      const issuedBy = new Map(issued.map((r) => [`${r.orderItemId}:${r.partId}`, r.issued]))
      const partBy = new Map(parts.map((p) => [p.id, p]))
      return items.map((i) => {
        const p = partBy.get(i.partId!)
        return {
          itemId: i.id,
          partId: i.partId!,
          description: i.description,
          code: p?.code ?? '',
          unit: p?.unit ?? 'piece',
          quantity: i.quantity,
          issued: issuedBy.get(`${i.id}:${i.partId}`) ?? '0.000',
          stock: p?.stock ?? '0.000',
        }
      })
    },

    /**
     * Cuentas por cobrar: órdenes entregadas a las que todavía se les debe, de
     * la entrega más antigua a la más reciente.
     */
    async receivables(actor: SessionUser): Promise<Order[]> {
      const candidates = await repo.deliveredWithTotal(actor.workshopId)
      const sums = await payments.sums(actor, candidates.map((o) => o.id))
      const ids = candidates.filter((o) => toHundredths(orderBalance(o, sums.get(o.id)!).balance) > 0).map((o) => o.id)
      const rows = await repo.getMany(actor.workshopId, ids)
      return (await toOrders(actor, rows)).sort((a, b) => a.deliveredAt!.getTime() - b.deliveredAt!.getTime())
    },

    /** Folios de las órdenes (para los movimientos de inventario). */
    async numbers(actor: SessionUser, ids: string[]) {
      return repo.numbers(actor.workshopId, [...new Set(ids)])
    },

    /**
     * Refacciones que salieron en órdenes terminadas o entregadas de vehículos
     * de ese modelo: en cuántas órdenes y en qué años del vehículo.
     */
    async usageForModel(actor: SessionUser, modelId: string): Promise<({ partId: string } & PartUsage)[]> {
      const vs = await vehicles.listByModel(actor, modelId)
      const yearOf = new Map(vs.map((v) => [v.id, v.year]))
      const usage = new Map<string, { orders: Set<string>; years: Set<number> }>()
      for (const r of await repo.partUsage(actor.workshopId, vs.map((v) => v.id))) {
        const u = usage.get(r.partId) ?? { orders: new Set(), years: new Set() }
        u.orders.add(r.orderId)
        const year = yearOf.get(r.vehicleId)
        if (year) u.years.add(year)
        usage.set(r.partId, u)
      }
      return [...usage].map(([partId, u]) => ({ partId, times: u.orders.size, years: [...u.years].sort((a, b) => a - b) }))
    },

    /** Historial de la orden (bitácora), del más antiguo al más reciente. */
    async history(actor: SessionUser, id: string): Promise<OrderEvent[]> {
      await getRow(actor, id)
      return orderHistorySchema.parse(await audit.list(actor, ORDER_AUDIT_ENTITY, id))
    },

    /**
     * Recibe el vehículo: la orden nace en `reception` y a nombre del dueño actual
     * del vehículo. Si el vehículo o su dueño son nuevos, se dan de alta en la misma transacción.
     */
    async create(actor: SessionUser, { vehicle: choice, ...data }: CreateOrderInput) {
      const row = await inTransaction(async (unit) => {
        const vehicle = await resolveVehicle(actor, choice, unit)
        const created = await unit.repo.create(actor.workshopId, {
          ...data,
          vehicleId: vehicle.id,
          customerId: vehicle.customerId,
          receivedById: actor.id,
        })
        await logEvent(unit, actor, created.id, { action: 'created', data: {} })
        return created
      })
      const [order] = await toOrders(actor, [row])
      return order!
    },

    /** Corrige los datos de recepción. No se permite si la orden ya está cerrada. */
    async update(actor: SessionUser, id: string, data: UpdateOrderInput) {
      return mutate(actor, id, async (unit, before) => {
        const after = (await unit.repo.update(actor.workshopId, id, data))!
        const changes = diffFields(before, after, RECEPTION_FIELDS)
        if (Object.keys(changes).length > 0) {
          await logEvent(unit, actor, id, { action: 'reception_updated', data: { changes } })
        }
        return after
      })
    },

    async addItem(actor: SessionUser, id: string, data: OrderItemInput) {
      return mutateQuote(actor, id, async (unit, row) => {
        await checkCatalog(actor, data, null)
        const item = await unit.repo.addItem(actor.workshopId, id, data)
        await logEvent(unit, actor, id, { action: 'item_added', data: { item: itemSnapshot(item) } })
        return row
      })
    },

    async updateItem(actor: SessionUser, id: string, itemId: string, data: OrderItemInput) {
      return mutateQuote(actor, id, async (unit, row) => {
        const before = await unit.repo.getItem(actor.workshopId, id, itemId)
        if (before) await checkCatalog(actor, data, before)
        const after = before && (await unit.repo.updateItem(actor.workshopId, id, itemId, data))
        if (!before || !after) throw notFound('Partida')
        const changes = diffFields(itemSnapshot(before), itemSnapshot(after), ITEM_FIELDS)
        if (Object.keys(changes).length > 0) {
          await logEvent(unit, actor, id, { action: 'item_updated', data: { item: itemSnapshot(after), changes } })
        }
        return row
      })
    },

    async deleteItem(actor: SessionUser, id: string, itemId: string) {
      return mutateQuote(actor, id, async (unit, row) => {
        const item = await unit.repo.deleteItem(actor.workshopId, id, itemId)
        if (!item) throw notFound('Partida')
        await logEvent(unit, actor, id, { action: 'item_removed', data: { item: itemSnapshot(item) } })
        return row
      })
    },

    async setDiscount(actor: SessionUser, id: string, discount: OrderDiscountInput) {
      return mutateQuote(actor, id, async (unit, before) => {
        const after = (await unit.repo.setDiscount(actor.workshopId, id, discount))!
        const [from, to] = [discountSnapshot(before), discountSnapshot(after)]
        if (JSON.stringify(from) !== JSON.stringify(to)) {
          await logEvent(unit, actor, id, { action: 'discount_changed', data: { from, to } })
        }
        return after
      })
    },

    /**
     * Mueve la orden de estado según `statusChanges`. Si la orden ya no está en
     * `from` (otra persona la movió), no se aplica. Cancelar guarda el estado
     * anterior y el motivo; reabrir los limpia.
     */
    async changeStatus(actor: SessionUser, id: string, { from, to, reason, returnItemIds }: ChangeOrderStatusInput) {
      const row = await inTransaction(async (unit) => {
        const current = await unit.repo.get(actor.workshopId, id, { lock: true })
        if (!current) throw notFound('Orden')
        if (current.status !== from) {
          throw new BusinessError(
            409,
            `La orden ya está en ${ORDER_STATUS_LABELS[current.status]}: alguien más la cambió. Revisa su estado actual.`,
          )
        }
        const change = statusChanges(current, actor.role).find((c) => c.to === to)
        if (!change) {
          const adminOnly = statusChanges(current, 'admin').some((c) => c.to === to)
          throw adminOnly
            ? new BusinessError(403, 'Solo el Administrador puede reabrir una orden')
            : new BusinessError(
                409,
                `No se puede pasar de ${ORDER_STATUS_LABELS[from]} a ${ORDER_STATUS_LABELS[to]}`,
              )
        }
        const creditBalance = to === 'delivered' ? await deliveryBalance(unit, actor, current, reason) : null
        const updated = await unit.repo.setStatus(actor.workshopId, id, {
          status: to,
          statusBeforeCancel: change.kind === 'cancel' ? from : null,
          cancelReason: change.kind === 'cancel' ? reason : null,
          deliveredAt: to === 'delivered' ? new Date() : null,
        })
        const effect = stockEffect(from, to)
        const stock = effect ? await syncStock(unit, actor, id, effect, returnItemIds) : null
        await logEvent(unit, actor, id, {
          action: 'status_changed',
          data: { from, to, reason, ...(stock ? { stock } : {}), ...(creditBalance ? { creditBalance } : {}) },
        })
        return updated!
      })
      return toDetail(actor, row)
    },

    /** PDF de la cotización con los datos y el logo del taller. No cambia el estado de la orden. */
    async quotePdf(actor: SessionUser, id: string) {
      const [order, workshop, logo] = await Promise.all([
        getRow(actor, id).then((row) => toDetail(actor, row)),
        workshops.get(actor),
        workshops.getLogo(actor),
      ])
      return { order, pdf: await renderQuotePdf({ order, workshop, logo: logo?.data ?? null }) }
    },
  }
}

export type OrdersService = ReturnType<typeof createOrdersService>

/**
 * Lo que el módulo `payments` consulta de las órdenes, sobre la conexión que se
 * le dé (la del cobro): así la orden queda bloqueada mientras se registra.
 */
export function createOrderBilling(repo: OrdersRepo): OrderBilling {
  const toBillable = (r: ServiceOrderRow | null): BillableOrder | null =>
    r && { id: r.id, number: r.number, status: r.status, total: r.total, customerId: r.customerId }
  return {
    lock: async (actor, id) => toBillable(await repo.get(actor.workshopId, id, { lock: true })),
    get: async (actor, id) => toBillable(await repo.get(actor.workshopId, id)),
    numbers: (actor, ids) => repo.numbers(actor.workshopId, [...new Set(ids)]),
  }
}

import type { OrderPartRequestRow, ServiceOrderRow } from '@erp/db'
import {
  ORDER_AUDIT_ENTITY,
  type OrderEventData,
  type OrderPartsInput,
  type PartPriceDecision,
  type PartRequest,
  type PartRequestAction,
  type PendingParts,
} from '@erp/shared'
import { mexicoToday } from '../../lib/dates.ts'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import { fromThousandths, type PartRequestCapture, toThousandths } from '../inventory/service.ts'
import type { UsersService } from '../users/service.ts'
import type { VehiclesService } from '../vehicles/service.ts'
import type { PartRequestsRepo } from './part-requests-repo.ts'
import { partTracks, track } from './part-tracks.ts'
import type { OrderUnit } from './service.ts'
import { moveOrder } from './status.ts'

/** Datos de proveedores (módulo `suppliers`) para pedirles piezas. */
export type SupplierContacts = {
  contacts: (actor: SessionUser, ids: string[]) => Promise<{ id: string; name: string; phone: string | null; active: boolean }[]>
}

type Deps = {
  unit: OrderUnit
  users: Pick<UsersService, 'getNames'>
  vehicles: Pick<VehiclesService, 'getMany'>
  suppliers: SupplierContacts
  inTransaction: <T>(fn: (unit: OrderUnit) => Promise<T>) => Promise<T>
  today?: () => string
}

type Step = Extract<OrderEventData, { action: 'part_tracking' }>['data']['step']

const recordStep = (
  audit: AuditService,
  actor: SessionUser,
  step: Step,
  r: Pick<OrderPartRequestRow, 'orderId' | 'description' | 'quantity'>,
  extra: { supplier?: string | null; note?: string } = {},
) =>
  audit.record(actor, {
    entityType: ORDER_AUDIT_ENTITY,
    entityId: r.orderId,
    action: 'part_tracking',
    data: { step, description: r.description, quantity: r.quantity, ...extra },
  })

/**
 * Piezas de las órdenes aprobadas: pedirlas, marcar que llegaron, devolver las
 * que no quedaron y decidir si subió el costo.
 */
export function createOrderParts({ unit: base, users, vehicles, suppliers, inTransaction, today = mexicoToday }: Deps) {
  /** Bloquea la orden y después el pedido, siempre en ese orden. */
  async function lockRequest(unit: OrderUnit, actor: SessionUser, id: string) {
    const found = await unit.requests.get(actor.workshopId, id)
    if (!found) throw notFound('Pieza')
    const order = (await unit.repo.get(actor.workshopId, found.orderId, { lock: true }))!
    return { order, request: (await unit.requests.get(actor.workshopId, id, { lock: true }))! }
  }

  async function pendingParts(actor: SessionUser): Promise<PendingParts> {
    const { tracked, open } = await track(base, actor)
    const toOrder = tracked.filter((t) => t.alloc.missing > 0)
    const requests = open.filter(({ request: r }) => !(r.status === 'arrived' && r.capturedAt && r.priceReview !== 'pending'))
    const orders = new Map([...toOrder, ...requests].map((x) => [x.order.id, x.order]))
    const partIds = [...new Set([...toOrder.map((t) => t.item.partId), ...requests.map((r) => r.request.partId)])]
    const [vs, takers, parts, known, costs] = await Promise.all([
      vehicles.getMany(actor, [...orders.values()].map((o) => o.vehicleId)),
      users.getNames(actor, [...orders.values()].flatMap((o) => (o.takenById ? [o.takenById] : []))),
      base.stock.stockOf(actor, partIds),
      base.stock.suppliersOf(actor, partIds),
      base.requests.quotedCosts(actor.workshopId, requests.flatMap((r) => (r.request.orderItemId ? [r.request.orderItemId] : []))),
    ])
    const contacts = new Map(
      (await suppliers.contacts(actor, [...known.map((k) => k.supplierId), ...requests.flatMap((r) => (r.request.supplierId ? [r.request.supplierId] : []))])).map(
        ({ active, ...s }) => [s.id, { active, s }],
      ),
    )
    const vehicleById = new Map(vs.map((v) => [v.id, v]))
    const takerById = new Map(takers.map((u) => [u.id, u]))
    const partById = new Map(parts.map((p) => [p.id, p]))
    const costById = new Map(costs.map((c) => [c.id, c.unitCost]))
    const orderRef = (o: ServiceOrderRow) => {
      const { make, model, year, plates, engine } = vehicleById.get(o.vehicleId)!
      return {
        id: o.id,
        number: o.number,
        status: o.status,
        vehicle: { make, model, year, plates, engine },
        takenBy: o.takenById ? (takerById.get(o.takenById) ?? null) : null,
      }
    }
    const partRef = (id: string) => {
      const { code, name, brandName, partNumber, unit } = partById.get(id)!
      return { id, code, name, brandName, partNumber, unit }
    }
    // El preferido o, si no hay, el de la compra más reciente (así vienen ordenados).
    const proposed = (partId: string) => {
      const k = known.find((x) => x.partId === partId && contacts.get(x.supplierId)?.active)
      return k ? contacts.get(k.supplierId)!.s : null
    }
    const now = today()
    return {
      toOrder: toOrder.map(({ order, item, alloc }) => ({
        order: orderRef(order),
        itemId: item.id,
        part: partRef(item.partId),
        description: item.description,
        quantity: fromThousandths(alloc.missing),
        supplier: proposed(item.partId),
        since: order.approvedAt!,
      })),
      requests: requests.map(({ request: r, order }): PartRequest => ({
        id: r.id,
        order: orderRef(order),
        itemId: r.orderItemId,
        part: partRef(r.partId),
        description: r.description,
        quantity: r.quantity,
        supplier: r.supplierId ? (contacts.get(r.supplierId)?.s ?? null) : null,
        since: r.status === 'ordered' ? r.createdAt : r.status === 'arrived' ? (r.arrivedAt ?? r.createdAt) : r.updatedAt,
        status: r.status,
        method: r.method,
        promisedOn: r.promisedOn,
        overdue: r.status === 'ordered' && r.promisedOn !== null && r.promisedOn < now,
        captured: r.capturedAt !== null,
        note: r.note,
        resolution: r.resolution,
        unitCost: r.unitCost,
        quotedCost: r.orderItemId ? (costById.get(r.orderItemId) ?? null) : null,
        priceReview: r.priceReview,
      })),
    }
  }

  return {
    pendingParts,

    /** Situación de las refacciones de una orden; vacío si no está aprobada. */
    async orderParts(actor: SessionUser, orderId: string) {
      return (await partTracks(base, actor)).get(orderId) ?? []
    },

    /** Marca piezas como pedidas a un proveedor (o ya recibidas, si `arrived`). */
    async orderFromSupplier(actor: SessionUser, input: OrderPartsInput) {
      const [supplier] = await suppliers.contacts(actor, [input.supplierId])
      if (!supplier?.active) {
        const message = supplier ? `${supplier.name} está inactivo` : 'Proveedor no encontrado'
        throw new BusinessError(400, message, { supplierId: [message] })
      }
      await inTransaction(async (unit) => {
        // Siempre en el mismo orden, para que dos pedidos simultáneos no se bloqueen entre sí.
        for (const id of [...new Set(input.items.map((i) => i.orderId))].sort()) {
          if (!(await unit.repo.get(actor.workshopId, id, { lock: true }))) throw notFound('Orden')
        }
        const { tracked } = await track(unit, actor)
        const left = new Map(tracked.map((t) => [t.item.id, t.alloc.missing]))
        for (const line of input.items) {
          const t = tracked.find((x) => x.item.id === line.itemId && x.order.id === line.orderId)
          const n = toThousandths(line.quantity)
          if (!t || n > left.get(line.itemId)!) {
            throw new BusinessError(409, `${t?.item.description ?? 'Una pieza'} ya se pidió o ya no hace falta: revisa la lista`)
          }
          left.set(line.itemId, left.get(line.itemId)! - n)
          const row = await unit.requests.insert({
            workshopId: actor.workshopId,
            orderId: line.orderId,
            orderItemId: line.itemId,
            partId: t.item.partId,
            description: t.item.description,
            quantity: line.quantity,
            status: input.arrived ? 'arrived' : 'ordered',
            method: input.method,
            supplierId: input.supplierId,
            promisedOn: input.promisedOn,
            arrivedAt: input.arrived ? new Date() : null,
          })
          await recordStep(unit.audit, actor, input.arrived ? 'arrived' : 'ordered', row, { supplier: supplier.name })
        }
      })
    },

    async requestAction(actor: SessionUser, id: string, action: PartRequestAction) {
      await inTransaction(async (unit) => {
        const { order, request: r } = await lockRequest(unit, actor, id)
        const set = (patch: Parameters<typeof unit.requests.update>[2]) => unit.requests.update(actor.workshopId, id, patch)
        const expect = (ok: boolean) => {
          if (!ok) throw new BusinessError(409, 'Esa pieza ya cambió: revisa su situación actual')
        }
        switch (action) {
          case 'arrived':
            expect(r.status === 'ordered')
            await set({ status: 'arrived', arrivedAt: new Date() })
            break
          case 'not_arrived':
            expect(r.status === 'arrived' && !r.capturedAt)
            if (order.status === 'finished' || order.status === 'delivered') {
              throw new BusinessError(409, 'La orden ya está terminada: la pieza ya se instaló')
            }
            await set({ status: 'ordered', arrivedAt: null })
            break
          case 'cancel':
            expect(r.status === 'ordered')
            await set({ status: 'cancelled' })
            break
          case 'captured':
            expect(!r.capturedAt && (r.status === 'arrived' || (r.status === 'rejected' && r.resolution === 'kept')))
            await set({ capturedAt: new Date() })
            break
          case 'returned':
          case 'kept':
            expect(r.status === 'rejected' && !r.resolution)
            await set({ resolution: action })
            break
        }
        await recordStep(unit.audit, actor, action === 'cancel' ? 'cancelled' : action, r)
      })
    },

    /**
     * La pieza salió más cara que lo cotizado: se respeta el precio, o la orden
     * vuelve a Cotización para que el cliente autorice. Conserva su lugar en el
     * reparto de existencias.
     */
    async decidePrice(actor: SessionUser, id: string, decision: PartPriceDecision) {
      await inTransaction(async (unit) => {
        const { order, request: r } = await lockRequest(unit, actor, id)
        if (r.priceReview !== 'pending') throw new BusinessError(409, 'Ya se decidió el precio de esa pieza')
        await unit.requests.update(actor.workshopId, id, { priceReview: decision === 'keep' ? 'kept' : 'reauthorized' })
        await recordStep(unit.audit, actor, decision === 'keep' ? 'price_kept' : 'price_reauthorized', r)
        if (decision === 'keep' || order.status === 'quote') return
        if (order.status !== 'approved' && order.status !== 'in_progress') {
          throw new BusinessError(409, 'La orden ya no está en trabajo: solo se puede respetar el precio')
        }
        await moveOrder(unit, actor, order, {
          to: 'quote',
          reason: `Reautorizar: ${r.description} costó más de lo cotizado`,
          keepApproval: true,
        })
      })
    },

    /** El mecánico reporta que la pieza no le queda: vuelve a faltar y hay que devolverla. */
    async reject(actor: SessionUser, orderId: string, itemId: string, note: string) {
      await inTransaction(async (unit) => {
        const order = await unit.repo.get(actor.workshopId, orderId, { lock: true })
        if (!order || order.mechanicId !== actor.id) throw notFound('Orden')
        const t = (await track(unit, actor)).tracked.find((x) => x.order.id === orderId && x.item.id === itemId)
        const working = order.status === 'approved' || order.status === 'in_progress'
        if (!working || !t || t.alloc.arrived + t.alloc.fromStock === 0) {
          throw new BusinessError(409, 'Esa pieza todavía no está en el taller o la orden ya no está en trabajo')
        }
        for (const r of await unit.requests.arrivedForItem(actor.workshopId, itemId, t.item.partId)) {
          await unit.requests.update(actor.workshopId, r.id, { status: 'rejected', note, priceReview: null })
          await recordStep(unit.audit, actor, 'rejected', r, { note })
        }
        if (t.alloc.fromStock > 0) {
          const r = await unit.requests.insert({
            workshopId: actor.workshopId,
            orderId,
            orderItemId: itemId,
            partId: t.item.partId,
            description: t.item.description,
            quantity: fromThousandths(t.alloc.fromStock),
            status: 'rejected',
            // Salió del almacén: ya está contada en la existencia.
            capturedAt: new Date(),
            note,
          })
          await recordStep(unit.audit, actor, 'rejected', r, { note })
        }
      })
    },
  }
}

/**
 * Lo que el inventario avisa al aplicar o cancelar una entrada, en su misma
 * transacción: así las piezas pedidas quedan recibidas y capturadas.
 */
export function createPartRequestCapture({ requests, audit }: { requests: PartRequestsRepo; audit: AuditService }): PartRequestCapture {
  return {
    /**
     * Liga los renglones a lo pedido a ese proveedor: primero lo que ya llegó sin
     * capturar y luego lo que venía en camino, de lo más viejo a lo más nuevo.
     */
    async receiptApplied(
      actor: SessionUser,
      receipt: { id: string; supplierId: string; lines: { partId: string; quantity: string; unitCost: string }[] },
    ) {
      const w = actor.workshopId
      const left = new Map<string, { n: number; unitCost: string }>()
      for (const l of receipt.lines) {
        left.set(l.partId, { n: (left.get(l.partId)?.n ?? 0) + toThousandths(l.quantity), unitCost: l.unitCost })
      }
      const found = await requests.uncaptured(w, receipt.supplierId, [...left.keys()])
      const rank = { arrived: 0, rejected: 1, ordered: 2, cancelled: 3 }
      found.sort((a, b) => rank[a.status] - rank[b.status])
      const quoted = new Map(
        (await requests.quotedCosts(w, found.flatMap((r) => (r.orderItemId ? [r.orderItemId] : [])))).map((c) => [c.id, c.unitCost]),
      )
      for (const r of found) {
        const line = left.get(r.partId)!
        const asked = toThousandths(r.quantity)
        const n = Math.min(asked, line.n)
        if (n === 0) continue
        line.n -= n
        const considered = r.orderItemId ? quoted.get(r.orderItemId) : null
        const patch = {
          quantity: fromThousandths(n),
          receiptId: receipt.id,
          capturedAt: new Date(),
          unitCost: line.unitCost,
          ...(r.status === 'ordered' ? { status: 'arrived' as const, arrivedAt: new Date() } : {}),
          priceReview: r.status !== 'rejected' && considered && Number(line.unitCost) > Number(considered) ? ('pending' as const) : null,
        }
        if (n < asked) {
          // Llegó una parte: el resto sigue como estaba.
          const { id: _, createdAt, updatedAt: __, ...rest } = r
          await requests.insert({ ...rest, createdAt, quantity: fromThousandths(asked - n) })
        }
        await requests.update(w, r.id, patch)
        await recordStep(audit, actor, r.status === 'ordered' ? 'arrived' : 'captured', { ...r, quantity: patch.quantity })
      }
    },

    receiptCancelled: (actor: SessionUser, receiptId: string) => requests.uncapture(actor.workshopId, receiptId),
  }
}

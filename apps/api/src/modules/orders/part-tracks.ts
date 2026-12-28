import type { OrderItemRow, OrderPartRequestRow, ServiceOrderRow } from '@erp/db'
import type { OrderPartTrack, PartSituation } from '@erp/shared'
import type { SessionUser } from '../../middleware/auth.ts'
import { fromThousandths, toThousandths } from '../inventory/service.ts'
import { allocatePart, type PartAllocation } from './allocation.ts'
import type { OrderUnit } from './service.ts'

type Tracked = {
  order: ServiceOrderRow
  item: OrderItemRow & { partId: string }
  alloc: PartAllocation
  /** Cuándo llega la que más tarda. */
  promisedOn: string | null
}

/** Reparte la existencia entre las órdenes aprobadas y dice qué falta en cada partida. */
export async function track(unit: OrderUnit, actor: SessionUser) {
  const [active, open] = await Promise.all([unit.requests.activeItems(actor.workshopId), unit.requests.open(actor.workshopId)])
  const items = active.map(({ order, item }) => ({ order, item: { ...item, partId: item.partId! } }))
  const partIds = [...new Set(items.map((i) => i.item.partId))]
  const stock = new Map((await unit.stock.stockOf(actor, partIds)).map((p) => [p.id, toThousandths(p.stock)]))

  // Piezas instaladas y ya descontadas cuya entrada falta: la existencia está de menos por ellas.
  const uncaptured = open.filter(({ request: r }) => !r.capturedAt && r.status === 'arrived' && partIds.includes(r.partId))
  const activeOrders = new Set(items.map((i) => i.order.id))
  const issued = new Map<string, number>()
  for (const orderId of new Set(uncaptured.map((u) => u.order.id).filter((id) => !activeOrders.has(id)))) {
    for (const r of await unit.stock.issued(actor, orderId)) issued.set(`${r.orderItemId}:${r.partId}`, toThousandths(r.issued))
  }

  const alloc = new Map<string, PartAllocation>()
  for (const partId of partIds) {
    const requests = open.map((o) => o.request).filter((r) => r.partId === partId)
    const sum = (rows: OrderPartRequestRow[]) => rows.reduce((n, r) => n + toThousandths(r.quantity), 0)
    const owedByItem = new Map<string, number>()
    for (const { request: r } of uncaptured) {
      if (r.partId === partId && r.orderItemId) owedByItem.set(r.orderItemId, (owedByItem.get(r.orderItemId) ?? 0) + toThousandths(r.quantity))
    }
    const owed = [...owedByItem].reduce((n, [itemId, q]) => n + Math.min(q, Math.max(0, issued.get(`${itemId}:${partId}`) ?? 0)), 0)
    const blocked = sum(requests.filter((r) => r.status === 'rejected' && !r.resolution && r.capturedAt))
    const needs = items
      .filter((i) => i.item.partId === partId)
      .map(({ item }) => {
        const own = requests.filter((r) => r.orderItemId === item.id)
        const arrived = own.filter((r) => r.status === 'arrived')
        return {
          itemId: item.id,
          need: toThousandths(item.quantity),
          arrivedCaptured: sum(arrived.filter((r) => r.capturedAt)),
          arrivedUncaptured: sum(arrived.filter((r) => !r.capturedAt)),
          ordered: sum(own.filter((r) => r.status === 'ordered')),
        }
      })
    for (const a of allocatePart(stock.get(partId) ?? 0, needs, { owed, blocked })) alloc.set(a.itemId, a)
  }
  const tracked: Tracked[] = items.map(({ order, item }) => {
    const dates = open
      .map((o) => o.request)
      .filter((r) => r.status === 'ordered' && r.orderItemId === item.id && r.partId === item.partId)
      .map((r) => r.promisedOn)
    // Si alguna no tiene fecha, no se promete ninguna.
    const promisedOn = dates.length && dates.every((d) => d !== null) ? dates.sort().at(-1)! : null
    return { order, item, alloc: alloc.get(item.id)!, promisedOn }
  })
  return { tracked, open }
}

const situationOf = (a: PartAllocation): PartSituation =>
  a.missing > 0 ? 'to_order' : a.ordered > 0 ? 'ordered' : a.arrived > 0 ? 'arrived' : 'in_stock'

const toTrack = ({ item, alloc, promisedOn }: Tracked): OrderPartTrack => ({
  itemId: item.id,
  partId: item.partId,
  description: item.description,
  quantity: item.quantity,
  situation: situationOf(alloc),
  missing: fromThousandths(alloc.missing),
  promisedOn,
})

/** Situación de las refacciones de cada orden aprobada. */
export async function partTracks(unit: OrderUnit, actor: SessionUser): Promise<Map<string, OrderPartTrack[]>> {
  const byOrder = new Map<string, OrderPartTrack[]>()
  for (const t of (await track(unit, actor)).tracked) byOrder.set(t.order.id, [...(byOrder.get(t.order.id) ?? []), toTrack(t)])
  return byOrder
}

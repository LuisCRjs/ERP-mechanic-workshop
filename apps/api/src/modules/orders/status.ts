import type { ServiceOrderRow } from '@erp/db'
import {
  type ChangeOrderStatusInput,
  orderBalance,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  isPartReady,
  statusBlocker,
  statusChanges,
  type StockLineSnapshot,
  stockEffect,
  toHundredths,
} from '@erp/shared'
import { BusinessError } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import { fromThousandths, type OrderStockMove, toThousandths } from '../inventory/service.ts'
import { logEvent, visible } from './access.ts'
import { pendingDrafts } from './item-drafts.ts'
import { partTracks } from './part-tracks.ts'
import type { OrderUnit } from './service.ts'
import { timerOnStatus, workTimers } from './work.ts'

/*
 * Cambio de estado de la orden: el único lugar que lo escribe. Todo cambio pasa
 * por `moveOrder`, que arrastra sus efectos (tiempo del mecánico, almacén,
 * fecha de aprobación e Historial) en la transacción de quien llama.
 */

/** Conserva cuándo se aprobó; volver a antes de aprobarse la saca del reparto de existencias. */
function approvedAfter(order: ServiceOrderRow, to: OrderStatus): Date | null {
  if (to === 'cancelled') return order.approvedAt
  if (to === 'reception' || to === 'diagnosis' || to === 'quote') return null
  return order.approvedAt ?? new Date()
}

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
      throw new BusinessError(400, 'Ese renglón no tiene piezas que regresar al almacén', {
        returnItemIds: ['Ese renglón no tiene piezas que regresar al almacén'],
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
    const line = { description: description.get(t.itemId) ?? 'Renglón quitado', quantity: fromThousandths(Math.abs(delta)) }
    ;(delta > 0 ? out : returned).push(line)
  }
  await unit.stock.move(actor, orderId, moves)
  return out.length || returned.length ? { out, returned } : null
}

type Move = {
  to: OrderStatus
  reason: string | null
  returnItemIds?: string[]
  /** Reautorizar el precio: vuelve a Cotización sin perder su lugar en el reparto de existencias. */
  keepApproval?: boolean
  /** Lo que queda a deber si se entrega a crédito, para la bitácora. */
  creditBalance?: string | null
}

/**
 * Aplica el cambio con todos sus efectos. `order` debe venir bloqueada; no revisa
 * si se permite: eso lo decide quien llama (`changeOrderStatus` para las personas).
 */
export async function moveOrder(unit: OrderUnit, actor: SessionUser, order: ServiceOrderRow, move: Move): Promise<ServiceOrderRow> {
  const { to, reason, returnItemIds, keepApproval, creditBalance } = move
  const from = order.status
  const cancelling = to === 'cancelled'
  const updated = await unit.repo.setStatus(actor.workshopId, order.id, {
    status: to,
    statusBeforeCancel: cancelling ? from : null,
    cancelReason: cancelling ? reason : null,
    deliveredAt: to === 'delivered' ? new Date() : null,
    approvedAt: keepApproval ? order.approvedAt : approvedAfter(order, to),
  })
  await timerOnStatus(unit, actor, order, to)
  const effect = stockEffect(from, to)
  const stock = effect ? await syncStock(unit, actor, order.id, effect, returnItemIds) : null
  await logEvent(unit, actor, order.id, {
    action: 'status_changed',
    data: { from, to, reason, ...(stock ? { stock } : {}), ...(creditBalance ? { creditBalance } : {}) },
  })
  return updated!
}

/** Lo que `statusBlocker` necesita saber de la orden para ese cambio. */
async function statusFacts(unit: OrderUnit, actor: SessionUser, order: ServiceOrderRow, to: OrderStatus) {
  const finishing = to === 'finished' || to === 'delivered'
  const [drafts, tracks, timers, sums, invoices] = await Promise.all([
    finishing ? pendingDrafts(unit, actor, [order.id]) : [],
    finishing && actor.role === 'mechanic' ? partTracks(unit, actor) : null,
    workTimers(unit, actor, [order.id]),
    to === 'delivered' ? unit.payments.sums(actor, [order.id]) : null,
    unit.invoices.active(actor, [order.id]),
  ])
  return {
    diagnosis: order.diagnosis,
    pendingDrafts: drafts.map((d) => d.description),
    missingParts: (tracks?.get(order.id) ?? []).filter((t) => !isPartReady(t.situation)).map((t) => t.description),
    timerStale: timers.get(order.id)!.stale,
    // La orden está bloqueada: un cobro simultáneo espera a que esto termine.
    balance: sums ? orderBalance({ status: 'delivered', total: order.total }, sums.get(order.id)!).balance : '0.00',
    invoice: invoices.get(order.id) ?? null,
  }
}

/**
 * Mueve la orden de estado según `statusChanges`. Si ya no está en `from` (otra
 * persona la movió), no se aplica. Cancelar guarda el estado anterior y el
 * motivo; reabrir los limpia.
 */
export async function changeOrderStatus(
  unit: OrderUnit,
  actor: SessionUser,
  id: string,
  { from, to, reason, returnItemIds }: ChangeOrderStatusInput,
): Promise<ServiceOrderRow> {
  const order = visible(actor, await unit.repo.get(actor.workshopId, id, { lock: true }))
  if (order.status !== from) {
    throw new BusinessError(
      409,
      `La orden ya está en ${ORDER_STATUS_LABELS[order.status]}: alguien más la cambió. Revisa su estado actual.`,
    )
  }
  if (!statusChanges(order, actor.role).some((c) => c.to === to)) {
    if (actor.role === 'mechanic') throw new BusinessError(403, 'Ese cambio de estado lo hace el mostrador')
    const adminOnly = statusChanges(order, 'admin').some((c) => c.to === to)
    throw adminOnly
      ? new BusinessError(403, 'Solo el Administrador puede reabrir una orden')
      : new BusinessError(409, `No se puede pasar de ${ORDER_STATUS_LABELS[from]} a ${ORDER_STATUS_LABELS[to]}`)
  }
  const facts = await statusFacts(unit, actor, order, to)
  const blocker = statusBlocker({ from, to }, actor.role, facts)
  if (blocker) throw new BusinessError(BLOCKER_STATUS[blocker.code], blocker.message)
  const creditBalance = to === 'delivered' && toHundredths(facts.balance) > 0 ? facts.balance : null
  if (creditBalance && !reason) {
    const message = 'Escribe por qué se entrega sin pagar'
    throw new BusinessError(400, message, { reason: [message] })
  }
  return moveOrder(unit, actor, order, { to, reason, returnItemIds, creditBalance })
}

const BLOCKER_STATUS = { invoice: 409, diagnosis: 400, drafts: 409, parts: 409, timer: 409, balance: 403 } as const

import {
  formatMoney,
  formatOrderNumber,
  formatPhone,
  type Order,
  type OrderDetail,
  PENDING_KIND_LABELS,
  PENDING_KINDS,
  type PendingKind,
  pendingKind,
  pendingSince,
  toHundredths,
} from '@erp/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CircleCheck, FilePen, HandCoins, Hourglass, type LucideIcon, UserRoundX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { orderQueryOptions, ordersKeys, pendingOrdersQueryOptions } from './api'
import { HomeList } from './home-list'
import { MechanicSelect } from './mechanic-select'
import { useOrderActions } from './order-actions'
import { orderMoney } from './order-money'
import { OrderRow } from './order-row'
import { OrderStatusBadge } from './status-badge'
import { TakeButton } from './take-button'

const EMPTY: Record<PendingKind, string> = {
  unassigned: 'Todas las órdenes tienen mecánico.',
  to_quote: 'No hay cotizaciones pendientes.',
  awaiting_approval: 'No hay clientes por responder.',
  to_deliver: 'No hay vehículos por entregar.',
}

/** Mismo ícono y color que la etiqueta de estado. */
const ICONS: Record<PendingKind, [LucideIcon, string]> = {
  unassigned: [UserRoundX, 'text-warning'],
  to_quote: [FilePen, ''],
  awaiting_approval: [Hourglass, 'text-warning'],
  to_deliver: [CircleCheck, 'text-success'],
}

/** Bandeja del mostrador: qué órdenes esperan que alguien haga algo, la que más lleva primero. */
export function PendingOrders() {
  const { data, isPending, isError } = useQuery(pendingOrdersQueryOptions)
  const { advance, dialogs } = useAdvanceOrder()
  if (isPending) return <p className="text-muted-foreground">Cargando pendientes…</p>
  if (isError) return <p className="text-destructive">No se pudieron cargar los pendientes.</p>
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
      {PENDING_KINDS.map((kind) => {
        const orders = data.filter((o) => pendingKind(o) === kind)
        const [icon, tone] = ICONS[kind]
        return (
          <HomeList key={kind} title={PENDING_KIND_LABELS[kind]} icon={icon} tone={tone} count={orders.length} empty={EMPTY[kind]}>
            {orders.map((o) => (
              <PendingRow key={o.id} order={o} kind={kind} onAdvance={advance} />
            ))}
          </HomeList>
        )
      })}
      {dialogs}
    </div>
  )
}

function PendingRow({ order, kind, onAdvance }: { order: Order; kind: PendingKind; onAdvance: (order: Order, kind: PendingKind) => void }) {
  const me = useCurrentUser()
  const money = orderMoney(order)
  const folio = formatOrderNumber(order.number)
  // Si la atiende otra persona, la acción se ofrece sin insistir.
  const variant = order.takenBy && order.takenBy.id !== me.id ? 'outline' : 'default'
  const what = kind === 'unassigned' || kind === 'to_quote' ? (order.diagnosis ?? order.reason) : null
  return (
    <OrderRow
      order={order}
      badge={kind === 'unassigned' ? <OrderStatusBadge status={order.status} quoteSentAt={order.quoteSentAt} /> : null}
      since={pendingSince(order)}
      customer={order.customer.name}
      actions={
        kind === 'unassigned' ? (
          <MechanicSelect order={order} editable />
        ) : (
          <>
            {kind === 'to_quote' ? (
              <Button variant={variant} asChild>
                <Link to="/orders/$orderId" params={{ orderId: order.id }} aria-label={`Cotizar ${folio}`}>
                  Cotizar
                </Link>
              </Button>
            ) : kind === 'awaiting_approval' ? (
              <Button variant={variant} aria-label={`Ya la autorizó, ${folio}`} onClick={() => onAdvance(order, kind)}>
                Ya la autorizó
              </Button>
            ) : toHundredths(order.balance) > 0 ? (
              <Button variant={variant} aria-label={`Cobrar y entregar ${folio}`} onClick={() => onAdvance(order, kind)}>
                <HandCoins aria-hidden /> Cobrar y entregar
              </Button>
            ) : (
              <Button variant={variant} aria-label={`Entregar ${folio}`} onClick={() => onAdvance(order, kind)}>
                Entregar
              </Button>
            )}
            <TakeButton order={order} variant="ghost" />
          </>
        )
      }
    >
      {what ? <p className="line-clamp-2 text-sm wrap-anywhere">{what}</p> : null}
      {kind === 'awaiting_approval' || kind === 'to_deliver' ? (
        <div className="flex flex-wrap items-center gap-x-4 text-sm tabular-nums max-sm:justify-between">
          <p className={money.tone}>
            <span className={money.tone ? undefined : 'text-muted-foreground'}>{money.label}</span>{' '}
            <span className="font-semibold">{formatMoney(money.amount)}</span>
          </p>
          {order.customer.phone ? (
            <a
              href={`tel:${order.customer.phone}`}
              aria-label={`Llamar a ${order.customer.name}, ${formatPhone(order.customer.phone)}`}
              className="relative z-10 inline-flex items-center rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring touch:min-h-11"
            >
              {formatPhone(order.customer.phone)}
            </a>
          ) : null}
        </div>
      ) : null}
    </OrderRow>
  )
}

/**
 * Autorizar, cobrar o entregar sin abrir la orden. Se vuelve a consultar antes:
 * la lista puede tener medio minuto de atraso. Los diálogos viven fuera del
 * renglón para que no se cierren si la lista se actualiza.
 */
function useAdvanceOrder() {
  const qc = useQueryClient()
  const busy = useRef(false)
  const [started, setStarted] = useState<{ order: OrderDetail; at: number } | null>(null)

  async function advance({ id, number }: Order, kind: PendingKind) {
    if (busy.current) return
    busy.current = true
    try {
      const order = await qc.fetchQuery({ ...orderQueryOptions(id), staleTime: 0 })
      if (pendingKind(order) === kind) setStarted({ order, at: Date.now() })
      else {
        toast.info(`${formatOrderNumber(number)} ya cambió`)
        void qc.invalidateQueries({ queryKey: ordersKeys.pending })
      }
    } catch (err) {
      toast.error(readApiError(err).message)
    } finally {
      busy.current = false
    }
  }

  return { advance, dialogs: started ? <AdvanceDialogs key={started.at} initial={started.order} /> : null }
}

function AdvanceDialogs({ initial }: { initial: OrderDetail }) {
  const { data: order = initial } = useQuery(orderQueryOptions(initial.id))
  const { advance, dialogs } = useOrderActions(order)
  // Se abre una sola vez, al montarse.
  useEffect(advance, [])
  return dialogs
}

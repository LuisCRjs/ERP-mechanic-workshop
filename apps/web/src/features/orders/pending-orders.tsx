import {
  formatMoney,
  formatOrderNumber,
  type Order,
  PENDING_KIND_LABELS,
  PENDING_KINDS,
  type PendingKind,
  pendingKind,
  pendingSince,
  toHundredths,
  vehicleLabel,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { pendingOrdersQueryOptions } from './api'
import { waitingText } from './format'
import { MechanicSelect } from './mechanic-select'
import { TakeButton } from './take-button'

const EMPTY: Record<PendingKind, string> = {
  unassigned: 'Todas las órdenes tienen mecánico.',
  to_quote: 'Nada por cotizar.',
  awaiting_approval: 'Ningún cliente tiene una cotización por autorizar.',
  to_deliver: 'Ningún vehículo por entregar.',
}

/** Bandeja del mostrador: qué órdenes esperan que alguien haga algo, la que más lleva primero. */
export function PendingOrders() {
  const { data, isPending, isError } = useQuery(pendingOrdersQueryOptions)
  if (isPending) return <p className="text-muted-foreground">Cargando pendientes…</p>
  if (isError) return <p className="text-destructive">No se pudieron cargar los pendientes.</p>
  return (
    <div className="grid items-start gap-6 md:grid-cols-2">
      {PENDING_KINDS.map((kind) => {
        const orders = data.filter((o) => pendingKind(o) === kind)
        return (
          <section key={kind} aria-label={PENDING_KIND_LABELS[kind]} className="grid gap-3">
            <h2 className="font-semibold">
              {PENDING_KIND_LABELS[kind]} <span className="font-normal text-muted-foreground">({orders.length})</span>
            </h2>
            {orders.length ? (
              <ul className="grid divide-y rounded-lg border bg-background">
                {orders.map((o) => (
                  <PendingRow key={o.id} order={o} kind={kind} />
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border bg-background p-4 text-sm text-muted-foreground">{EMPTY[kind]}</p>
            )}
          </section>
        )
      })}
    </div>
  )
}

function PendingRow({ order, kind }: { order: Order; kind: PendingKind }) {
  const owes = kind === 'to_deliver' && toHundredths(order.balance) > 0
  return (
    <li className="grid gap-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <Link to="/orders/$orderId" params={{ orderId: order.id }} className="min-w-0 font-medium hover:underline">
          {vehicleLabel(order.vehicle)}
        </Link>
        <span className="shrink-0 text-sm tabular-nums" title="Tiempo esperando">
          {waitingText(pendingSince(order))}
        </span>
      </div>
      <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
        <span className="font-mono">{formatOrderNumber(order.number)}</span>
        {order.vehicle.plates ? <span className="font-mono">{order.vehicle.plates}</span> : null}
        <span>{order.customer.name}</span>
      </p>
      {kind === 'unassigned' ? <MechanicSelect order={order} editable /> : null}
      {(kind === 'to_quote' || kind === 'unassigned') && (order.diagnosis || order.reason) ? (
        <p className="line-clamp-2 text-sm wrap-anywhere">{order.diagnosis ?? order.reason}</p>
      ) : null}
      {kind === 'awaiting_approval' || kind === 'to_deliver' ? (
        <p className="text-sm tabular-nums">
          {formatMoney(order.total)}
          {owes ? <span className="text-destructive"> Debe {formatMoney(order.balance)}</span> : null}
        </p>
      ) : null}
      {kind !== 'unassigned' ? (
        <div>
          <TakeButton order={order} />
        </div>
      ) : null}
    </li>
  )
}

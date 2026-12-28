import { formatOrderNumber, type OrderStatus, vehicleLabel, type WorkOrder } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { OrderStatusBadge } from '@/features/orders/status-badge'
import { TimerText } from '@/features/orders/work-tracking'
import { useSeenOrders, workNews } from './work-news'

/** Primero lo que el mecánico puede trabajar ya; después lo que espera al mostrador. */
const GROUPS: { title: string; statuses: OrderStatus[] }[] = [
  { title: 'En proceso', statuses: ['in_progress'] },
  { title: 'Aprobadas, listas para empezar', statuses: ['approved'] },
  { title: 'Por diagnosticar o revisar', statuses: ['reception', 'diagnosis'] },
  { title: 'Esperando autorización', statuses: ['quote'] },
  { title: 'Terminadas, por entregar', statuses: ['finished'] },
]

/** Órdenes asignadas al mecánico, en tarjetas pensadas para el celular. */
export function WorkPage({ orders }: { orders: WorkOrder[] }) {
  const seen = useSeenOrders((s) => s.seen)
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Mis órdenes</h1>
      {orders.length === 0 ? (
        <p className="rounded-lg border bg-background p-6 text-muted-foreground">
          No tienes órdenes asignadas.
        </p>
      ) : null}
      {GROUPS.map(({ title, statuses }) => {
        const items = orders.filter((o) => statuses.includes(o.status))
        if (items.length === 0) return null
        return (
          <section key={title} aria-label={title} className="grid gap-3">
            <h2 className="font-semibold">
              {title} <span className="font-normal text-muted-foreground">({items.length})</span>
            </h2>
            <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {items.map((o) => {
                const news = workNews(seen[o.id], o)
                return (
                <li key={o.id}>
                  <Link
                    to="/work/$orderId"
                    params={{ orderId: o.id }}
                    className="flex h-full items-center gap-3 rounded-xl border bg-card p-4 shadow-sm outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="grid min-w-0 flex-1 gap-1">
                      {news ? (
                        <span className="justify-self-start rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">{news}</span>
                      ) : null}
                      <span className="font-medium">{vehicleLabel(o.vehicle)}</span>
                      <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                        <span className="font-mono text-foreground">{o.vehicle.plates ?? 'Sin placas'}</span>
                        {o.vehicle.unitNumber ? <span>No. {o.vehicle.unitNumber}</span> : null}
                        <span className="font-mono">{formatOrderNumber(o.number)}</span>
                      </span>
                      {o.reason ? <span className="line-clamp-2 text-sm wrap-anywhere">{o.reason}</span> : null}
                      {o.pendingDrafts ? (
                        <span className="text-sm text-warning">
                          {o.pendingDrafts === 1 ? 'El mostrador está por elegir 1 cosa que pediste' : `El mostrador está por elegir ${o.pendingDrafts} cosas que pediste`}
                        </span>
                      ) : null}
                      {o.missingParts !== null && (o.missingParts > 0 || !o.pendingDrafts) ? (
                        <span className={`text-sm ${o.missingParts ? 'text-warning' : 'text-success'}`}>
                          {o.missingParts === 0
                            ? 'Con todas sus piezas'
                            : o.missingParts === 1
                              ? 'Falta 1 pieza'
                              : `Faltan ${o.missingParts} piezas`}
                        </span>
                      ) : null}
                      {o.status === 'in_progress' ? (
                        <span className="text-sm">
                          <TimerText timer={o.timer} />
                        </span>
                      ) : null}
                      {statuses.length > 1 ? (
                        <span>
                          <OrderStatusBadge status={o.status} />
                        </span>
                      ) : null}
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

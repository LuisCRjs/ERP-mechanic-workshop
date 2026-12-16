import { formatOrderNumber, isOrderOpen, type Order } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { History, TriangleAlert } from 'lucide-react'
import { ordersQueryOptions } from './api'
import { formatDateTime, formatMileage } from './format'

/**
 * Órdenes anteriores del vehículo: la más reciente (para su kilometraje) y las
 * que siguen abiertas. `current` es la orden que se edita, que no cuenta.
 */
export function useVehicleHistory(vehicleId: string | undefined, current?: Pick<Order, 'id' | 'number'>) {
  // Las 100 más recientes: de sobra para la última y las abiertas de un vehículo.
  const { data } = useQuery({ ...ordersQueryOptions({ vehicleId, perPage: 100 }), enabled: !!vehicleId })
  // keepPreviousData puede traer, por un momento, las órdenes del vehículo anterior.
  const items = (data?.items ?? []).filter((o) => o.vehicleId === vehicleId && o.id !== current?.id)
  const previous = current ? items.filter((o) => o.number < current.number) : items
  return {
    lastOrder: previous[0] ?? null,
    openOrders: items.filter((o) => isOrderOpen(o.status)),
  }
}

export function VehicleHistoryNotes({ lastOrder, openOrders }: ReturnType<typeof useVehicleHistory>) {
  if (!lastOrder && openOrders.length === 0) return null
  return (
    <div className="grid gap-2 text-sm">
      {lastOrder ? (
        <p className="flex items-center gap-2 text-muted-foreground">
          <History className="size-4 shrink-0" aria-hidden />
          <span>
            Último kilometraje registrado:{' '}
            <span className="font-medium text-foreground tabular-nums">{formatMileage(lastOrder.mileage)}</span> en{' '}
            {formatOrderNumber(lastOrder.number)} ({formatDateTime(lastOrder.createdAt)})
          </span>
        </p>
      ) : null}
      {openOrders.length > 0 ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span>
            {openOrders.length === 1 ? 'Este vehículo ya tiene una orden abierta: ' : 'Este vehículo ya tiene órdenes abiertas: '}
            {openOrders.map((o, i) => (
              <span key={o.id}>
                {i > 0 ? ', ' : null}
                <Link to="/orders/$orderId" params={{ orderId: o.id }} className="font-mono font-medium underline">
                  {formatOrderNumber(o.number)}
                </Link>
              </span>
            ))}
            . Puedes crear otra de todos modos.
          </span>
        </div>
      ) : null}
    </div>
  )
}

import { formatOrderNumber, isOrderOpen, type Order } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { TriangleAlert } from 'lucide-react'
import { ordersQueryOptions } from './api'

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

/** Avisa si el vehículo ya tiene otra orden sin cerrar. */
export function VehicleHistoryNotes({
  openOrders,
  creating = false,
}: Pick<ReturnType<typeof useVehicleHistory>, 'openOrders'> & { creating?: boolean }) {
  if (openOrders.length === 0) return null
  return (
    <p role="status" className="flex items-start gap-2 text-sm text-warning">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {openOrders.length === 1 ? 'Este vehículo ya tiene una orden abierta: ' : 'Este vehículo ya tiene órdenes abiertas: '}
        {openOrders.map((o, i) => (
          <span key={o.id}>
            {i > 0 ? ', ' : null}
            <Link to="/orders/$orderId" params={{ orderId: o.id }} className="py-3 font-mono font-medium whitespace-nowrap underline underline-offset-4">
              {formatOrderNumber(o.number)}
            </Link>
          </span>
        ))}
        .{creating ? ' Puedes crear otra.' : null}
      </span>
    </p>
  )
}

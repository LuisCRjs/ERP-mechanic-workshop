import { formatOrderNumber, type Order, vehicleLabel } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { rowLinkClass } from '@/components/data-list'
import { cn } from '@/lib/utils'
import { waitingText } from './format'

/** El folio, que abre la orden desde cualquier parte del renglón (el renglón lleva `relative`). */
export function OrderLink({ order, className }: { order: { id: string; number: number }; className?: string }) {
  return (
    <Link
      to="/orders/$orderId"
      params={{ orderId: order.id }}
      className={cn(rowLinkClass, 'font-mono whitespace-nowrap', className)}
    >
      {formatOrderNumber(order.number)}
    </Link>
  )
}

/** "Placas DTB4522": el nombre del dato en gris y el dato en letra fija. */
export function VehicleDatum({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted-foreground">{label}</span> <span className="font-mono">{children}</span>
    </span>
  )
}

export function Waiting({ since }: { since: Date }) {
  return <span className="shrink-0 text-sm text-muted-foreground tabular-nums">Lleva {waitingText(since)}</span>
}

/** Orden en las listas de Inicio: folio, vehículo y placas arriba; abajo lo propio de cada lista. */
export function OrderRow({
  order,
  badge,
  since,
  customer,
  children,
  actions,
}: {
  order: { id: string; number: number; vehicle: Pick<Order['vehicle'], 'make' | 'model' | 'year' | 'plates'> }
  badge?: ReactNode
  since: Date
  customer?: string
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <li className="relative grid gap-1 p-4 transition-colors hover:bg-muted/40">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <OrderLink order={order} className="text-lg" />
          {badge}
        </div>
        <Waiting since={since} />
      </div>
      <p className="font-semibold wrap-anywhere">{vehicleLabel(order.vehicle)}</p>
      <p className="flex flex-wrap gap-x-4 text-sm">
        {order.vehicle.plates ? <VehicleDatum label="Placas">{order.vehicle.plates}</VehicleDatum> : null}
        {customer ? <span className="wrap-anywhere">{customer}</span> : null}
      </p>
      {children}
      {/* Por encima del enlace del renglón: cada botón responde por su cuenta. */}
      {actions ? <div className="relative z-10 mt-2 flex w-fit flex-wrap items-center gap-2">{actions}</div> : null}
    </li>
  )
}

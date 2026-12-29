import { formatMoney, type Order, vehicleLabel } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { formatMileage, formatShortDateTime } from './format'
import { orderMoney, orderMoneyNote } from './order-money'
import { OrderLink, VehicleDatum } from './order-row'
import { OrderStatusBadge } from './status-badge'

/*
 * Lista de órdenes, en la página de órdenes y en la ficha del cliente. Tabla
 * cuando caben sus columnas (896 px) y, si no, renglones; es un solo HTML,
 * igual que `DataList`, que cambia mucho antes y aquí quedaría apretada.
 */
export function OrdersTable({
  items,
  status,
  emptyMessage,
  showCustomer = true,
  dimmed,
}: {
  items: Order[] | undefined
  status: 'pending' | 'error' | 'success'
  /** Qué se ve sin órdenes: un texto o `EmptyState`. */
  emptyMessage: ReactNode
  showCustomer?: boolean
  dimmed?: boolean
}) {
  if (status === 'pending') return <Message>Cargando…</Message>
  if (status === 'error' || !items) {
    return (
      <Message role="alert" className="text-destructive">
        No se pudieron cargar las órdenes.
      </Message>
    )
  }
  if (items.length === 0) return typeof emptyMessage === 'string' ? <Message>{emptyMessage}</Message> : emptyMessage

  return (
    <div className={cn('@container/orders min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs', dimmed && 'opacity-60 transition-opacity')}>
      {/* Los roles van escritos: al cambiar `display`, algunos navegadores dejan de anunciar la tabla. */}
      <table role="table" aria-label="Órdenes" className="w-full text-sm @max-4xl/orders:block">
        <thead role="rowgroup" className="@max-4xl/orders:sr-only">
          <tr role="row" className="border-b">
            <Head>Folio</Head>
            <Head>Vehículo</Head>
            <Head>Placas</Head>
            {showCustomer ? <Head>Cliente</Head> : null}
            <Head>Motivo</Head>
            <Head>Estado</Head>
            <Head className="text-right">Importe</Head>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y @max-4xl/orders:block">
          {items.map((o) => (
            <Row key={o.id} order={o} showCustomer={showCustomer} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Row({ order: o, showCustomer }: { order: Order; showCustomer: boolean }) {
  const money = orderMoney(o)
  const note = orderMoneyNote(o)
  const mechanic = o.mechanic ? (
    <span className="text-muted-foreground">{o.mechanic.name}</span>
  ) : o.status === 'delivered' || o.status === 'cancelled' ? null : (
    <span className="text-warning">Sin mecánico</span>
  )
  return (
    <tr
      role="row"
      className="relative transition-colors hover:bg-muted/50 @max-4xl/orders:grid @max-4xl/orders:grid-cols-[minmax(0,1fr)_auto] @max-4xl/orders:gap-x-6 @max-4xl/orders:gap-y-1 @max-4xl/orders:p-4 @2xl/orders:@max-4xl/orders:grid-cols-2"
    >
      <Cell className="whitespace-nowrap @max-4xl/orders:col-start-1 @max-4xl/orders:row-start-1">
        <OrderLink order={o} className="text-base @max-4xl/orders:text-lg" />
        <span className="block text-xs text-muted-foreground @max-4xl/orders:hidden">{formatShortDateTime(o.createdAt)}</span>
      </Cell>
      <Cell className="@4xl/orders:min-w-46 @max-4xl/orders:col-span-full @max-4xl/orders:row-start-2 @2xl/orders:@max-4xl/orders:col-span-1">
        <span className="block text-sm font-semibold @max-4xl/orders:text-base">{vehicleLabel(o.vehicle)}</span>
        <span className="block text-xs text-muted-foreground tabular-nums @max-4xl/orders:hidden">{formatMileage(o.mileage)}</span>
      </Cell>
      <Cell className="@max-4xl/orders:col-span-full @max-4xl/orders:row-start-3 @2xl/orders:@max-4xl/orders:col-span-1">
        <span className="font-mono whitespace-nowrap @max-4xl/orders:hidden">
          {o.vehicle.plates ?? <span className="font-sans text-muted-foreground">Sin placas</span>}
        </span>
        <span className="flex flex-wrap gap-x-4 @4xl/orders:text-xs">
          <span className="@4xl/orders:hidden">
            {o.vehicle.plates ? (
              <VehicleDatum label="Placas">{o.vehicle.plates}</VehicleDatum>
            ) : (
              <span className="text-muted-foreground">Sin placas</span>
            )}
          </span>
          {o.vehicle.unitNumber ? <VehicleDatum label="Unidad">{o.vehicle.unitNumber}</VehicleDatum> : null}
        </span>
      </Cell>
      {showCustomer ? (
        <Cell className="@4xl/orders:min-w-40 @max-4xl/orders:col-span-full @2xl/orders:@max-4xl/orders:col-span-1 @2xl/orders:@max-4xl/orders:col-start-2 @2xl/orders:@max-4xl/orders:row-start-2">
          <Link
            to="/customers/$customerId"
            params={{ customerId: o.customer.id }}
            // En renglones, todo el renglón abre la orden: el cliente solo se lee.
            className="relative z-10 inline-block rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring @max-4xl/orders:pointer-events-none"
          >
            {o.customer.name}
          </Link>
        </Cell>
      ) : null}
      <Cell className="@max-4xl/orders:col-span-full @max-4xl/orders:text-muted-foreground @max-4xl/orders:empty:hidden @2xl/orders:@max-4xl/orders:col-span-1 @2xl/orders:@max-4xl/orders:col-start-2 @2xl/orders:@max-4xl/orders:row-start-3">
        {o.reason ? (
          <span className="line-clamp-2" title={o.reason}>
            {o.reason}
          </span>
        ) : null}
      </Cell>
      <Cell className="@max-4xl/orders:col-start-2 @max-4xl/orders:row-start-1 @max-4xl/orders:justify-self-end">
        <OrderStatusBadge status={o.status} quoteSentAt={o.quoteSentAt} />
        <span className="mt-1 block text-xs @max-4xl/orders:hidden">{mechanic}</span>
      </Cell>
      <Cell className="text-right tabular-nums @max-4xl/orders:col-span-full @max-4xl/orders:mt-1 @max-4xl/orders:flex @max-4xl/orders:items-baseline @max-4xl/orders:gap-3">
        <span className="text-left @4xl/orders:hidden">{mechanic}</span>
        {/* En la tabla, el importe arriba y qué es debajo; en renglones, "Debe $1,640.24". */}
        <span className="flex flex-col @max-4xl/orders:ml-auto @max-4xl/orders:flex-row-reverse @max-4xl/orders:flex-wrap @max-4xl/orders:items-baseline @max-4xl/orders:gap-x-1.5">
          {money.kind === 'unquoted' ? null : (
            <span className={cn('font-semibold whitespace-nowrap @max-4xl/orders:text-base', money.kind !== 'paid' && money.tone)}>
              {formatMoney(money.amount)}
            </span>
          )}
          <span className={cn('text-xs @max-4xl/orders:text-sm', money.tone || 'text-muted-foreground')}>{money.label}</span>
          {note ? <span className="text-xs whitespace-nowrap text-muted-foreground @max-4xl/orders:w-full">{note}</span> : null}
        </span>
      </Cell>
    </tr>
  )
}

function Head({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      role="columnheader"
      scope="col"
      className={cn('h-11 px-3 text-left font-medium whitespace-nowrap text-muted-foreground first:pl-5 last:pr-5', className)}
      {...props}
    />
  )
}

function Cell({ className, ...props }: React.ComponentProps<'td'>) {
  return (
    <td
      role="cell"
      className={cn('wrap-anywhere @4xl/orders:px-3 @4xl/orders:py-3 @4xl/orders:align-top @4xl/orders:first:pl-5 @4xl/orders:last:pr-5', className)}
      {...props}
    />
  )
}

function Message({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('rounded-xl border bg-card px-6 py-10 text-center text-sm text-muted-foreground shadow-xs', className)} {...props} />
}

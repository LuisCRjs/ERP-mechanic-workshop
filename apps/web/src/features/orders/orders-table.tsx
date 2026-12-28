import { formatMoney, formatOrderNumber, fromHundredths, type Order, toHundredths, vehicleLabel } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateTime, formatMileage } from './format'
import { OrderStatusBadge } from './status-badge'

/** Tabla de órdenes, usada en la página de órdenes y en la ficha del cliente. */
export function OrdersTable({
  items,
  status,
  emptyMessage,
  showCustomer = true,
  dimmed,
}: {
  items: Order[] | undefined
  status: 'pending' | 'error' | 'success'
  emptyMessage: string
  showCustomer?: boolean
  dimmed?: boolean
}) {
  const columns = 5 + (showCustomer ? 1 : 0)
  return (
    <div className="rounded-lg border bg-background">
      <Table className={dimmed ? 'opacity-60 transition-opacity' : undefined}>
        <TableHeader>
          <TableRow>
            <TableHead>Folio</TableHead>
            <TableHead>Vehículo</TableHead>
            <TableHead>Motivo</TableHead>
            {showCustomer ? <TableHead>Cliente</TableHead> : null}
            <TableHead>Estado</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {status === 'pending' ? (
            <MessageRow columns={columns}>Cargando…</MessageRow>
          ) : status === 'error' || !items ? (
            <MessageRow columns={columns} className="text-destructive">
              No se pudieron cargar las órdenes.
            </MessageRow>
          ) : items.length === 0 ? (
            <MessageRow columns={columns}>{emptyMessage}</MessageRow>
          ) : (
            items.map((o) => (
              <TableRow key={o.id}>
                {/* Folio con la fecha de recepción debajo. */}
                <TableCell>
                  <Link to="/orders/$orderId" params={{ orderId: o.id }} className="font-mono font-medium hover:underline">
                    {formatOrderNumber(o.number)}
                  </Link>
                  <div className="text-xs text-muted-foreground">{formatDateTime(o.createdAt)}</div>
                </TableCell>
                {/* Vehículo completo: marca, modelo y año; debajo placas, número de serie y kilometraje. */}
                <TableCell className="whitespace-normal">
                  <div className="font-medium">{vehicleLabel(o.vehicle)}</div>
                  <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span>
                      Placas <span className="font-mono text-foreground">{o.vehicle.plates ?? '—'}</span>
                    </span>
                    {o.vehicle.unitNumber ? (
                      <span>
                        No. económico <span className="font-mono text-foreground">{o.vehicle.unitNumber}</span>
                      </span>
                    ) : null}
                    <span>
                      Serie <span className="font-mono text-foreground">{o.vehicle.vin ?? '—'}</span>
                    </span>
                    <span className="tabular-nums text-foreground">{formatMileage(o.mileage)}</span>
                  </div>
                </TableCell>
                {/* Motivo en máximo dos renglones; completo al pasar el mouse. */}
                <TableCell className="max-w-64 whitespace-normal">
                  {o.reason ? (
                    <p className="line-clamp-2 text-sm wrap-anywhere" title={o.reason}>
                      {o.reason}
                    </p>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                {showCustomer ? (
                  <TableCell>
                    <Link to="/customers/$customerId" params={{ customerId: o.customer.id }} className="hover:underline">
                      {o.customer.name}
                    </Link>
                  </TableCell>
                ) : null}
                <TableCell>
                  <OrderStatusBadge status={o.status} />
                  {o.mechanic ? <div className="mt-1 text-xs text-muted-foreground">{o.mechanic.name}</div> : null}
                </TableCell>
                {/* Total con el saldo debajo. */}
                <TableCell className="text-right tabular-nums">
                  <div className="font-medium">{formatMoney(o.total)}</div>
                  <div className="text-xs">
                    <BalanceText balance={o.balance} />
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}

function MessageRow({ columns, className, children }: { columns: number; className?: string; children: React.ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className={`h-24 text-center text-muted-foreground ${className ?? ''}`}>
        {children}
      </TableCell>
    </TableRow>
  )
}

/** Saldo de la orden: lo que debe (rojo), pagada o lo que se le debe devolver. */
function BalanceText({ balance }: { balance: string }) {
  const n = toHundredths(balance)
  if (n === 0) return <span className="text-muted-foreground">Sin saldo</span>
  if (n > 0) return <span className="font-medium text-destructive">Debe {formatMoney(balance)}</span>
  return <span className="text-warning">A favor {formatMoney(fromHundredths(-n))}</span>
}

import { formatMoney, formatOrderNumber, fromHundredths, type Order, toHundredths, vehicleLabel } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateTime } from './format'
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
  const columns = 6 + (showCustomer ? 1 : 0)
  return (
    <div className="rounded-lg border bg-background">
      <Table className={dimmed ? 'opacity-60 transition-opacity' : undefined}>
        <TableHeader>
          <TableRow>
            <TableHead>Folio</TableHead>
            <TableHead>Recibido</TableHead>
            <TableHead>Vehículo</TableHead>
            {showCustomer ? <TableHead>Cliente</TableHead> : null}
            <TableHead>Estado</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Saldo</TableHead>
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
                <TableCell className="font-mono font-medium">
                  <Link to="/orders/$orderId" params={{ orderId: o.id }} className="hover:underline">
                    {formatOrderNumber(o.number)}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{formatDateTime(o.createdAt)}</TableCell>
                <TableCell>
                  {vehicleLabel(o.vehicle)}
                  {o.vehicle.plates ? (
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{o.vehicle.plates}</span>
                  ) : null}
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
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(o.total)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  <BalanceText balance={o.balance} />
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

/** Saldo de la orden: lo que debe (rojo), pagada (—) o lo que se le debe devolver. */
function BalanceText({ balance }: { balance: string }) {
  const n = toHundredths(balance)
  if (n === 0) return <span className="text-muted-foreground">—</span>
  if (n > 0) return <span className="font-medium text-destructive">{formatMoney(balance)}</span>
  return <span className="text-amber-700">A favor {formatMoney(fromHundredths(-n))}</span>
}

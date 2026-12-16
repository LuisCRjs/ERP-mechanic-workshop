import { formatMoney, formatOrderNumber, formatPhone, fromHundredths, toHundredths, vehicleLabel } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateTime } from '@/features/orders/format'
import { Stat } from '@/features/suppliers/payables-page'
import { receivablesQueryOptions } from './api'

const DAY = 86_400_000
/** Días desde la entrega a partir de los cuales se marca en rojo. */
const LATE_DAYS = 15

/** Órdenes entregadas a crédito que todavía deben, de la entrega más antigua a la más reciente. */
export function ReceivablesPage() {
  const { data = [], isPending, isError } = useQuery(receivablesQueryOptions())
  const now = Date.now()
  const days = (d: Date | null) => (d ? Math.floor((now - d.getTime()) / DAY) : 0)
  const total = fromHundredths(data.reduce((s, o) => s + toHundredths(o.balance), 0))
  const late = fromHundredths(data.filter((o) => days(o.deliveredAt) >= LATE_DAYS).reduce((s, o) => s + toHundredths(o.balance), 0))

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Cuentas por cobrar</h1>
        <p className="text-muted-foreground">Órdenes entregadas con saldo pendiente. Para cobrar, entra a la orden.</p>
      </div>
      <div className="flex flex-wrap gap-4">
        <Stat label="Por cobrar" value={formatMoney(total)} />
        <Stat label={`Con ${LATE_DAYS} días o más`} value={formatMoney(late)} danger />
        <Stat label="Órdenes" value={String(data.length)} />
      </div>
      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Folio</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Vehículo</TableHead>
              <TableHead>Entregada</TableHead>
              <TableHead className="text-right">Días</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Saldo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow>Cargando…</MessageRow>
            ) : isError ? (
              <MessageRow className="text-destructive">No se pudieron cargar las cuentas por cobrar.</MessageRow>
            ) : data.length === 0 ? (
              <MessageRow>No hay órdenes pendientes de cobro.</MessageRow>
            ) : (
              data.map((o) => {
                const d = days(o.deliveredAt)
                return (
                  <TableRow key={o.id}>
                    <TableCell className="font-mono font-medium">
                      <Link to="/orders/$orderId" params={{ orderId: o.id }} className="hover:underline">
                        {formatOrderNumber(o.number)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Link to="/customers/$customerId" params={{ customerId: o.customer.id }} className="hover:underline">
                        {o.customer.name}
                      </Link>
                      <div className="text-xs text-muted-foreground tabular-nums">{formatPhone(o.customer.phone)}</div>
                    </TableCell>
                    <TableCell>
                      {vehicleLabel(o.vehicle)}
                      {o.vehicle.plates ? <span className="ml-2 font-mono text-xs text-muted-foreground">{o.vehicle.plates}</span> : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {o.deliveredAt ? formatDateTime(o.deliveredAt) : '—'}
                    </TableCell>
                    <TableCell className={`text-right tabular-nums ${d >= LATE_DAYS ? 'font-medium text-destructive' : ''}`}>{d}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(o.total)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatMoney(o.balance)}</TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function MessageRow({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={7} className={`h-24 text-center text-muted-foreground ${className ?? ''}`}>
        {children}
      </TableCell>
    </TableRow>
  )
}

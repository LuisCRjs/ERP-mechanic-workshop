import {
  type Collections,
  CUSTOMER_PAYMENT_KIND_LABELS,
  formatMoney,
  formatOrderNumber,
  PAYMENT_METHOD_LABELS,
  toHundredths,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDay } from '@/features/inventory/receipts-page'
import { collectionsQueryOptions } from './api'
import { today } from './collect-dialog'

export type CollectionsFilters = { from?: string; to?: string }

/** Cobros y devoluciones de un día (o rango) con lo que debe haber por forma de pago. Sin cierre ni arqueo. */
export function CollectionsPage({
  filters,
  onSearch,
}: {
  filters: CollectionsFilters
  onSearch: (f: CollectionsFilters) => void
}) {
  const { data, isPending, isError, isPlaceholderData } = useQuery(collectionsQueryOptions(filters))
  const from = filters.from ?? filters.to ?? today()
  const to = filters.to ?? from

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cobros</h1>
          <p className="text-muted-foreground">Lo cobrado y devuelto por fecha de cobro, con totales por forma de pago.</p>
        </div>
        <div className="flex items-end gap-2">
          <div className="grid gap-1">
            <Label htmlFor="collections-from">Desde</Label>
            <Input
              id="collections-from"
              type="date"
              value={from}
              onChange={(e) => e.target.value && onSearch({ from: e.target.value, to: e.target.value > to ? e.target.value : to })}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="collections-to">Hasta</Label>
            <Input
              id="collections-to"
              type="date"
              value={to}
              min={from}
              onChange={(e) => e.target.value && onSearch({ from, to: e.target.value })}
            />
          </div>
        </div>
      </div>

      {isPending ? (
        <p className="text-muted-foreground">Cargando…</p>
      ) : isError ? (
        <p className="text-destructive">No se pudieron cargar los cobros.</p>
      ) : (
        <div className={`grid gap-6 ${isPlaceholderData ? 'opacity-60' : ''}`}>
          <MethodTotals data={data} />
          <PaymentsTable data={data} />
        </div>
      )}
    </div>
  )
}

function MethodTotals({ data }: { data: Collections }) {
  const anyRefund = toHundredths(data.total.refunded) > 0
  return (
    <div className="rounded-lg border bg-background">
      <Table aria-label="Totales por forma de pago">
        <TableHeader>
          <TableRow>
            <TableHead>Forma de pago</TableHead>
            <TableHead className="text-right">Cobrado</TableHead>
            {anyRefund ? <TableHead className="text-right">Devuelto</TableHead> : null}
            <TableHead className="text-right">Neto</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.byMethod.map((m) => (
            <TableRow key={m.method} className={toHundredths(m.collected) || toHundredths(m.refunded) ? undefined : 'text-muted-foreground'}>
              <TableCell>{PAYMENT_METHOD_LABELS[m.method]}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(m.collected)}</TableCell>
              {anyRefund ? <TableCell className="text-right tabular-nums">{formatMoney(m.refunded)}</TableCell> : null}
              <TableCell className="text-right font-medium tabular-nums">{formatMoney(m.net)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>Total</TableCell>
            <TableCell className="text-right tabular-nums">{formatMoney(data.total.collected)}</TableCell>
            {anyRefund ? <TableCell className="text-right tabular-nums">{formatMoney(data.total.refunded)}</TableCell> : null}
            <TableCell className="text-right text-base font-semibold tabular-nums">{formatMoney(data.total.net)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}

function PaymentsTable({ data }: { data: Collections }) {
  const range = data.from !== data.to
  return (
    <div className="rounded-lg border bg-background">
      <Table aria-label="Movimientos">
        <TableHeader>
          <TableRow>
            {range ? <TableHead>Fecha</TableHead> : null}
            <TableHead>Orden</TableHead>
            <TableHead>Cliente</TableHead>
            <TableHead>Movimiento</TableHead>
            <TableHead>Registró</TableHead>
            <TableHead className="text-right">Importe</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.payments.length === 0 ? (
            <TableRow>
              <TableCell colSpan={range ? 6 : 5} className="h-24 text-center text-muted-foreground">
                Sin cobros en {range ? 'estas fechas' : 'este día'}.
              </TableCell>
            </TableRow>
          ) : (
            data.payments.map((p) => (
              <TableRow key={p.id} className={p.cancelled ? 'text-muted-foreground' : undefined}>
                {range ? <TableCell className="whitespace-nowrap">{formatDay(p.paidOn)}</TableCell> : null}
                <TableCell className="font-mono">
                  <Link to="/orders/$orderId" params={{ orderId: p.orderId }} className="hover:underline">
                    {formatOrderNumber(p.orderNumber)}
                  </Link>
                </TableCell>
                <TableCell>{p.customer.name}</TableCell>
                <TableCell>
                  {CUSTOMER_PAYMENT_KIND_LABELS[p.kind]} · {PAYMENT_METHOD_LABELS[p.method]}
                  {p.reference ? <div className="text-xs text-muted-foreground">{p.reference}</div> : null}
                  {p.cancelled ? <div className="text-xs text-destructive">Cancelado: {p.cancelReason}</div> : null}
                </TableCell>
                <TableCell>{p.createdBy.name}</TableCell>
                <TableCell
                  className={`text-right tabular-nums ${p.cancelled ? 'line-through' : 'font-medium'} ${p.kind === 'refund' && !p.cancelled ? 'text-destructive' : ''}`}
                >
                  {p.kind === 'refund' ? '−' : ''}
                  {formatMoney(p.amount)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}

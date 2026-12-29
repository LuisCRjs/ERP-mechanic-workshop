import {
  type Collections,
  CUSTOMER_PAYMENT_KIND_LABELS,
  formatMoney,
  formatOrderNumber,
  CUSTOMER_PAYMENT_METHOD_LABELS,
  toHundredths,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { DataList, InRows, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Summary, SummaryItem } from '@/components/summary'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDay } from '@/features/inventory/receipts-page'
import { cn } from '@/lib/utils'
import { collectionsQueryOptions } from './api'
import { today } from '@/lib/dates'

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
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cobros</h1>
          <p className="text-muted-foreground">El dinero que recibiste y devolviste.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 max-sm:w-full">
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
        <p role="alert" className="text-destructive">No se pudieron cargar los cobros.</p>
      ) : data.payments.length === 0 ? (
        <EmptyState title={data.from === data.to ? 'No hubo cobros este día' : 'No hubo cobros en estas fechas'}>
          Cambia la fecha para ver otros días.
        </EmptyState>
      ) : (
        <div className={cn('grid grid-cols-1 gap-4 sm:gap-6', isPlaceholderData && 'opacity-60')}>
          <MethodTotals data={data} />
          <PaymentsList data={data} />
        </div>
      )}
    </div>
  )
}

const moved = (m: { collected: string; refunded: string }) => toHundredths(m.collected) > 0 || toHundredths(m.refunded) > 0
const refundText = (refunded: string) => (toHundredths(refunded) > 0 ? `Devuelto ${formatMoney(refunded)}` : null)

/** Lo que debe haber en total y por forma de pago; las que no se usaron van en una sola frase. */
function MethodTotals({ data }: { data: Collections }) {
  const unused = data.byMethod.filter((m) => !moved(m)).map((m) => CUSTOMER_PAYMENT_METHOD_LABELS[m.method].toLowerCase())
  return (
    <Summary note={unused.length ? `Sin cobros con ${new Intl.ListFormat('es-MX', { type: 'disjunction' }).format(unused)}.` : null}>
      <SummaryItem
        label="Quedó en total"
        value={formatMoney(data.total.net)}
        detail={toHundredths(data.total.refunded) > 0 ? `Cobrado ${formatMoney(data.total.collected)}, devuelto ${formatMoney(data.total.refunded)}` : null}
      />
      {data.byMethod.filter(moved).map((m) => (
        <SummaryItem key={m.method} label={CUSTOMER_PAYMENT_METHOD_LABELS[m.method]} value={formatMoney(m.net)} detail={refundText(m.refunded)} />
      ))}
    </Summary>
  )
}

function PaymentsList({ data }: { data: Collections }) {
  return (
    <DataList
      label="Cobros y devoluciones"
      rows={data.payments}
      rowKey={(p) => p.id}
      empty={null}
      rowClassName={(p) => (p.cancelled ? 'text-muted-foreground' : undefined)}
      columns={[
        {
          header: 'Orden',
          slot: 'title',
          cell: (p) => (
            <Link to="/orders/$orderId" params={{ orderId: p.orderId }} className={`${rowLinkClass} font-mono whitespace-nowrap`}>
              {formatOrderNumber(p.orderNumber)}
            </Link>
          ),
        },
        { header: 'Cliente', slot: 'detail', className: 'font-medium text-foreground!', cell: (p) => p.customer.name },
        {
          header: 'Forma de pago',
          slot: 'side',
          cell: (p) => (
            <>
              {CUSTOMER_PAYMENT_METHOD_LABELS[p.method]}
              {p.kind === 'refund' ? <SubLine>{CUSTOMER_PAYMENT_KIND_LABELS.refund}</SubLine> : null}
            </>
          ),
        },
        {
          header: 'Fecha',
          slot: 'extra',
          cell: (p) => (
            <>
              <span className="whitespace-nowrap">{formatDay(p.paidOn)}</span>
              {p.reference ? <SubLine>{p.reference}</SubLine> : null}
              {p.cancelled ? <SubLine className="text-destructive">Cancelado: {p.cancelReason}</SubLine> : null}
            </>
          ),
        },
        {
          header: 'Cobró',
          slot: 'extra',
          cell: (p) => (
            <>
              <InRows>{p.kind === 'refund' ? 'Devolvió ' : 'Cobró '}</InRows>
              {p.createdBy.name}
            </>
          ),
        },
        {
          header: 'Importe',
          slot: 'amount',
          align: 'right',
          cell: (p) => (
            <span className={p.cancelled ? 'text-muted-foreground line-through' : undefined}>
              {p.kind === 'refund' ? '−' : ''}
              {formatMoney(p.amount)}
            </span>
          ),
        },
      ]}
    />
  )
}

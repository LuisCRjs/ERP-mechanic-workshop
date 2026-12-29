import { formatMoney, formatOrderNumber, formatPhone, fromHundredths, toHundredths, vehicleLabel } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { DataList, InRows, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Summary, SummaryItem } from '@/components/summary'
import { formatDay } from '@/features/inventory/receipts-page'
import { daysBetween, today } from '@/lib/dates'
import { receivablesQueryOptions } from './api'

/** Días desde la entrega a partir de los cuales se marca como atrasada. */
const LATE_DAYS = 15

const localDay = (d: Date) => d.toLocaleDateString('en-CA')

/** "Atrasada, 25 días", "Hace 4 días": se entiende sin depender del color. */
export function sinceDelivery(days: number): string {
  if (days >= LATE_DAYS) return `Atrasada, ${days} días`
  if (days <= 0) return 'Hoy'
  return days === 1 ? 'Ayer' : `Hace ${days} días`
}

/** Órdenes entregadas a crédito que todavía deben, de la entrega más antigua a la más reciente. */
export function ReceivablesPage() {
  const { data, status } = useQuery(receivablesQueryOptions())
  const rows = data ?? []
  const now = today()
  const days = (d: Date | null) => (d ? daysBetween(localDay(d), now) : 0)
  const sum = (list: typeof rows) => list.reduce((s, o) => s + toHundredths(o.balance), 0)
  const late = sum(rows.filter((o) => days(o.deliveredAt) >= LATE_DAYS))

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Por cobrar</h1>
        <p className="text-muted-foreground">Clientes que ya se llevaron su vehículo y todavía deben.</p>
      </div>
      {rows.length ? (
        <Summary>
          <SummaryItem label="Te deben" value={formatMoney(fromHundredths(sum(rows)))} />
          <SummaryItem label={`Con ${LATE_DAYS} días o más`} value={formatMoney(fromHundredths(late))} danger={late > 0} muted={late === 0} />
          <SummaryItem label="Órdenes" value={String(rows.length)} />
        </Summary>
      ) : null}
      <DataList
        label="Órdenes por cobrar"
        rows={data}
        rowKey={(o) => o.id}
        status={status}
        errorMessage="No se pudo cargar lo que te deben."
        empty={<EmptyState title="Nadie te debe">Aquí salen las órdenes que entregas a crédito.</EmptyState>}
        columns={[
          {
            header: 'Orden',
            slot: 'title',
            cell: (o) => (
              <Link to="/orders/$orderId" params={{ orderId: o.id }} className={`${rowLinkClass} font-mono whitespace-nowrap`}>
                {formatOrderNumber(o.number)}
              </Link>
            ),
          },
          {
            header: 'Cliente',
            slot: 'detail',
            className: 'text-foreground!',
            cell: (o) => (
              <>
                <InTable>
                  <Link to="/customers/$customerId" params={{ customerId: o.customer.id }} className="font-medium hover:underline">
                    {o.customer.name}
                  </Link>
                  {o.customer.phone ? (
                    <SubLine className="tabular-nums">
                      <a href={`tel:${o.customer.phone}`} className="hover:underline">
                        {formatPhone(o.customer.phone)}
                      </a>
                    </SubLine>
                  ) : null}
                </InTable>
                <InRows className="font-medium">{o.customer.name}</InRows>
              </>
            ),
          },
          {
            header: 'Vehículo',
            slot: 'extra',
            cell: (o) => (
              <>
                {vehicleLabel(o.vehicle)}
                {o.vehicle.plates ? <span className="ml-2 font-mono">{o.vehicle.plates}</span> : null}
              </>
            ),
          },
          {
            header: 'Entregada',
            slot: 'side',
            cell: (o) => {
              if (!o.deliveredAt) return null
              const d = days(o.deliveredAt)
              return (
                <>
                  <InTable>{formatDay(localDay(o.deliveredAt))}</InTable>
                  <SubLine className={d >= LATE_DAYS ? 'text-destructive' : undefined}>{sinceDelivery(d)}</SubLine>
                </>
              )
            },
          },
          { header: 'Total', slot: 'hidden', align: 'right', className: 'text-muted-foreground', cell: (o) => formatMoney(o.total) },
          { header: 'Debe', slot: 'amount', align: 'right', cell: (o) => formatMoney(o.balance) },
        ]}
      />
    </div>
  )
}

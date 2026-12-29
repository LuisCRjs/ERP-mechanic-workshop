import { formatMoney, formatOrderNumber, type Sale, sumTotals, vehicleLabel } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { DataList, rowLinkClass } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { formatDay } from '@/features/inventory/receipts-page'

/** Ventas sin factura de una de las pestañas, con lo que suman. */
export function SalesList({
  label,
  note,
  rows,
  status,
  empty,
}: {
  label: string
  /** Qué son, en una frase. */
  note: string
  rows: Sale[] | undefined
  status: 'pending' | 'error' | 'success'
  empty: string
}) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <p className="text-muted-foreground">{note}</p>
        {rows?.length ? (
          <p className="text-muted-foreground">
            Suman <span className="text-2xl font-semibold text-foreground tabular-nums">{formatMoney(sumTotals(rows))}</span>
          </p>
        ) : null}
      </div>
      <DataList
        label={label}
        rows={rows}
        rowKey={(o) => o.id}
        status={status}
        errorMessage="No se pudieron cargar las ventas."
        empty={<EmptyState title={empty} />}
        columns={[
          {
            header: 'Orden',
            slot: 'title',
            cell: (o) => (
              <Link to="/orders/$orderId" params={{ orderId: o.id }} search={{ tab: 'payments' }} className={`${rowLinkClass} font-mono whitespace-nowrap`}>
                {formatOrderNumber(o.number)}
              </Link>
            ),
          },
          { header: 'Cliente', slot: 'detail', cell: (o) => o.customer.name },
          { header: 'Vehículo', slot: 'extra', cell: (o) => vehicleLabel(o.vehicle) },
          { header: 'Último cobro', slot: 'extra', className: 'whitespace-nowrap', cell: (o) => (o.paidOn ? formatDay(o.paidOn) : 'Sin cobrar') },
          { header: 'Total', slot: 'amount', align: 'right', cell: (o) => formatMoney(o.total) },
        ]}
      />
    </div>
  )
}

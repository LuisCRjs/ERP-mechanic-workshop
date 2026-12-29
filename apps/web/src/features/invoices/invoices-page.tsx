import { formatInvoiceNumber, formatMoney, formatOrderNumber, type SearchInvoicesInput } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Download, FileText } from 'lucide-react'
import { useCallback } from 'react'
import { DataList, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatShortDateTime } from '@/features/orders/format'
import { invoicePdfUrl, invoicesQueryOptions, invoiceXmlUrl } from './api'
import { InvoiceStatusText } from './invoice-status'

/** Facturas del mes, para buscarlas o pasárselas al contador. */
export function InvoicesPage({ filters, onSearch }: { filters: SearchInvoicesInput; onSearch: (f: SearchInvoicesInput) => void }) {
  const { data, status, isPlaceholderData } = useQuery(invoicesQueryOptions(filters))
  const onText = useCallback((q: string | undefined) => onSearch({ ...filters, q, page: undefined }), [filters, onSearch])

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Facturas</h1>
          <p className="text-muted-foreground">Las que les has hecho a tus clientes.</p>
        </div>
        {data ? (
          <p className="text-muted-foreground">
            Facturado <span className="text-2xl font-semibold text-foreground tabular-nums">{formatMoney(data.amount)}</span>
            {data.items.some((i) => i.test) ? ' sin contar las de prueba' : null}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2 sm:gap-3">
        <SearchBox label="Buscar facturas" placeholder="Folio, RFC o nombre…" value={filters.q} onSearch={onText} />
        <Input
          type="month"
          aria-label="Mes"
          className="max-sm:flex-1 sm:w-44"
          value={filters.month ?? ''}
          onChange={(e) => e.target.value && onSearch({ ...filters, month: e.target.value, page: undefined })}
        />
      </div>
      <DataList
        label="Facturas"
        rows={data?.items}
        rowKey={(i) => i.id}
        status={status}
        errorMessage="No se pudieron cargar las facturas."
        dimmed={isPlaceholderData}
        rowClassName={(i) => (i.status === 'cancelled' ? 'text-muted-foreground' : undefined)}
        empty={
          filters.q ? (
            <EmptyState
              title={`Nada coincide con “${filters.q}”`}
              action={
                <Button variant="outline" onClick={() => onSearch({ month: filters.month })}>
                  Quitar filtros
                </Button>
              }
            />
          ) : (
            <EmptyState title="No hay facturas este mes">Se hacen en la orden, en Cobros.</EmptyState>
          )
        }
        columns={[
          {
            header: 'Factura',
            slot: 'title',
            cell: (i) => (
              <>
                <Link to="/orders/$orderId" params={{ orderId: i.orderId }} search={{ tab: 'payments' }} className={`font-mono whitespace-nowrap ${rowLinkClass}`}>
                  {formatInvoiceNumber(i.number)}
                </Link>
                <SubLine>
                  Orden <span className="font-mono whitespace-nowrap">{formatOrderNumber(i.orderNumber)}</span>
                </SubLine>
              </>
            ),
          },
          {
            header: 'Cliente',
            slot: 'detail',
            cell: (i) => (
              <>
                {i.receiver.legalName}
                <InTable className="block text-muted-foreground">{i.receiver.rfc}</InTable>
              </>
            ),
          },
          { header: 'Estado', slot: 'extra', className: 'whitespace-nowrap', cell: (i) => <InvoiceStatusText invoice={i} /> },
          { header: 'Fecha', slot: 'extra', className: 'whitespace-nowrap', cell: (i) => (i.stampedAt ? formatShortDateTime(i.stampedAt) : '—') },
          {
            header: 'Total',
            slot: 'amount',
            align: 'right',
            cell: (i) => <span className={i.status === 'cancelled' ? 'line-through' : undefined}>{formatMoney(i.total)}</span>,
          },
          {
            header: 'Descargar',
            hideHeader: true,
            slot: 'action',
            cell: (i) => (
              <span className="flex">
                <Button variant="ghost" size="icon" asChild>
                  <a href={invoicePdfUrl(i.id)} target="_blank" rel="noreferrer" aria-label={`Ver PDF de ${formatInvoiceNumber(i.number)}`}>
                    <FileText aria-hidden />
                  </a>
                </Button>
                {/* En celular se descarga desde la orden: aquí le quita lugar al nombre. */}
                <InTable>
                  <Button variant="ghost" size="icon" asChild>
                    <a href={invoiceXmlUrl(i.id)} download aria-label={`Descargar XML de ${formatInvoiceNumber(i.number)}`}>
                      <Download aria-hidden />
                    </a>
                  </Button>
                </InTable>
              </span>
            ),
          },
        ]}
      />
      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['factura', 'facturas']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}
    </div>
  )
}

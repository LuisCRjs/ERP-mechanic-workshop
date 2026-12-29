import {
  formatMoney,
  formatReceiptNumber,
  type ReceiptSummary,
  type SearchReceiptsInput,
  STOCK_RECEIPT_STATUS_LABELS,
  STOCK_RECEIPT_STATUSES,
  type StockReceiptStatus,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useCallback } from 'react'
import { DataList, InRows, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { receiptsQueryOptions } from './api'

const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' })
/** "2026-12-15" → "15 dic 2026" (fecha sin hora: se lee en UTC para no correrse de día). */
export const formatDay = (d: string) => date.format(new Date(`${d}T00:00:00Z`))

export function ReceiptStatusBadge({ status }: { status: StockReceiptStatus }) {
  const variant = status === 'applied' ? 'default' : status === 'cancelled' ? 'destructive' : 'outline'
  return <Badge variant={variant}>{STOCK_RECEIPT_STATUS_LABELS[status]}</Badge>
}

export function ReceiptsPage({ filters, onSearch }: { filters: SearchReceiptsInput; onSearch: (f: SearchReceiptsInput) => void }) {
  const { data, status, isPlaceholderData } = useQuery(receiptsQueryOptions(filters))
  const onText = useCallback((q: string | undefined) => onSearch({ ...filters, q, page: undefined }), [filters, onSearch])

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Entradas</h1>
          <p className="text-muted-foreground">Las refacciones que compras y llegan al taller.</p>
        </div>
        <Button className="max-sm:w-full" asChild>
          <Link to="/receipts/new">
            <Plus aria-hidden /> Nueva entrada
          </Link>
        </Button>
      </div>
      <div className="flex flex-wrap gap-2 sm:gap-3">
        <SearchBox label="Buscar entradas" placeholder="Folio, proveedor o factura…" value={filters.q} onSearch={onText} />
        <NativeSelect
          aria-label="Estado"
          className="sm:w-44"
          value={filters.status ?? ''}
          onChange={(e) => onSearch({ ...filters, status: (e.target.value || undefined) as StockReceiptStatus | undefined, page: undefined })}
        >
          <option value="">Todos los estados</option>
          {STOCK_RECEIPT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STOCK_RECEIPT_STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <DataList
        label="Entradas"
        rows={data?.items}
        rowKey={(r) => r.id}
        status={status}
        errorMessage="No se pudieron cargar las entradas."
        dimmed={isPlaceholderData}
        empty={
          filters.q || filters.status || filters.supplierId ? (
            <EmptyState
              title={filters.q ? `Nada coincide con “${filters.q}”` : 'No hay entradas con ese filtro'}
              action={
                <Button variant="outline" onClick={() => onSearch({})}>
                  Quitar filtros
                </Button>
              }
            />
          ) : (
            <EmptyState title="Todavía no hay entradas">Carga la factura de una compra y se llena sola.</EmptyState>
          )
        }
        columns={[
          {
            header: 'Folio',
            slot: 'title',
            cell: (r: ReceiptSummary) => (
              <Link to="/receipts/$receiptId" params={{ receiptId: r.id }} className={`${rowLinkClass} font-mono whitespace-nowrap`}>
                {formatReceiptNumber(r.number)}
              </Link>
            ),
          },
          { header: 'Proveedor', slot: 'detail', className: 'font-medium text-foreground!', cell: (r) => r.supplier.name },
          {
            header: 'Factura',
            slot: 'extra',
            cell: (r) =>
              r.supplierInvoice ? (
                <>
                  <InRows>Factura </InRows>
                  {r.supplierInvoice}
                </>
              ) : (
                <InTable className="text-muted-foreground">—</InTable>
              ),
          },
          { header: 'Fecha', slot: 'extra', className: 'whitespace-nowrap', cell: (r) => formatDay(r.receivedOn) },
          { header: 'Estado', slot: 'side', cell: (r) => <ReceiptStatusBadge status={r.status} /> },
          {
            header: 'Total con IVA',
            slot: 'amount',
            align: 'right',
            cell: (r) => (
              <>
                {formatMoney(r.purchaseTotal)}
                {r.paymentTerms === 'credit' ? <SubLine>A crédito</SubLine> : null}
              </>
            ),
          },
        ]}
      />
      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['entrada', 'entradas']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}
    </div>
  )
}

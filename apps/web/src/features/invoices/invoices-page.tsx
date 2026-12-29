import { formatInvoiceNumber, formatMoney, formatOrderNumber, type SearchInvoicesInput } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Download, FileText } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'
import { DataList, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatShortDateTime } from '@/features/orders/format'
import { salesQueryOptions } from '@/features/payments/api'
import { complementsQueryOptions, invoicePdfUrl, invoicesQueryOptions, invoiceXmlUrl } from './api'
import { ComplementsList } from './complements-list'
import { InvoiceStatusText } from './invoice-status'
import type { InvoiceView } from './invoice-views'
import { SalesList } from './sales-list'

type Filters = SearchInvoicesInput & { month: string; view?: InvoiceView }

/** Las facturas hechas, y las ventas sin factura según el comprobante que les toca. */
export function InvoicesPage({ filters, onSearch }: { filters: Filters; onSearch: (f: Partial<Filters>) => void }) {
  const { view = 'done', month } = filters
  const sales = useQuery(salesQueryOptions(month))
  const complements = useQuery(complementsQueryOptions(month))
  const missing = complements.data?.missing.length ?? 0
  const pending = sales.data?.toInvoice.length ?? 0
  const tabs = useRef<HTMLDivElement>(null)
  // En celular las pestañas no caben: la elegida siempre queda a la vista.
  useEffect(() => {
    tabs.current?.querySelector('[data-state=active]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [view, pending, missing])

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Facturas</h1>
          <p className="text-muted-foreground">Las que ya hiciste y las ventas que no tienen.</p>
        </div>
        {/* Las que faltan se ven todas, sean del mes que sean. */}
        {view === 'to-invoice' ? null : (
          <Input
            type="month"
            aria-label="Mes"
            className="max-sm:w-full sm:w-44"
            value={month}
            onChange={(e) => e.target.value && onSearch({ ...filters, month: e.target.value, page: undefined })}
          />
        )}
      </div>
      <Tabs value={view} onValueChange={(v) => onSearch({ month, view: v === 'done' ? undefined : (v as InvoiceView) })} className="min-w-0 grid-cols-1">
        <TabsList ref={tabs} aria-label="Tipos de venta">
          <TabsTrigger value="done">Hechas</TabsTrigger>
          <TabsTrigger value="complements">Complementos{missing ? ` (${missing})` : ''}</TabsTrigger>
          <TabsTrigger value="to-invoice">Por facturar{pending ? ` (${pending})` : ''}</TabsTrigger>
          <TabsTrigger value="public">Público en general</TabsTrigger>
          <TabsTrigger value="notes">Notas de venta</TabsTrigger>
        </TabsList>
        <TabsContent value="done" className="min-w-0">
          <DoneInvoices filters={filters} onSearch={onSearch} />
        </TabsContent>
        <TabsContent value="complements" className="min-w-0">
          <ComplementsList data={complements.data} status={complements.status} />
        </TabsContent>
        <TabsContent value="to-invoice" className="min-w-0">
          <SalesList label="Ventas por facturar" note="Pidieron factura y falta hacerla." rows={sales.data?.toInvoice} status={sales.status} empty="No falta ninguna factura" />
        </TabsContent>
        <TabsContent value="public" className="min-w-0">
          <SalesList label="Ventas a público en general" note="Sin factura, pagadas por terminal o a una cuenta fiscal." rows={sales.data?.public} status={sales.status} empty="No hay ventas a público en general este mes" />
        </TabsContent>
        <TabsContent value="notes" className="min-w-0">
          <SalesList label="Ventas con nota de venta" note="También son ingresos: ve con tu contador cómo declararlas." rows={sales.data?.note} status={sales.status} empty="No hay notas de venta este mes" />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Facturas del mes, para buscarlas o pasárselas al contador. */
function DoneInvoices({ filters: { view: _, ...filters }, onSearch }: { filters: Filters; onSearch: (f: Partial<Filters>) => void }) {
  const { data, status, isPlaceholderData } = useQuery(invoicesQueryOptions(filters))
  const { month, q: current } = filters
  const onText = useCallback((q: string | undefined) => q !== current && onSearch({ month, q }), [month, current, onSearch])

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap gap-2 sm:gap-3">
        <SearchBox label="Buscar facturas" placeholder="Folio, RFC o nombre…" value={filters.q} onSearch={onText} />
        {data ? (
          <p className="self-center text-muted-foreground sm:ml-auto">
            Facturado <span className="text-2xl font-semibold text-foreground tabular-nums">{formatMoney(data.amount)}</span>
            {data.items.some((i) => i.test) ? ' sin contar las de prueba' : null}
          </p>
        ) : null}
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

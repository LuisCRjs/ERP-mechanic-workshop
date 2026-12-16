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
import { Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { receiptsQueryOptions } from './api'
import { MessageRow } from './parts-page'

const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' })
/** "2026-12-15" → "15 dic 2026" (fecha sin hora: se lee en UTC para no correrse de día). */
export const formatDay = (d: string) => date.format(new Date(`${d}T00:00:00Z`))

export function ReceiptStatusBadge({ status }: { status: StockReceiptStatus }) {
  const variant = status === 'applied' ? 'default' : status === 'cancelled' ? 'destructive' : 'outline'
  return <Badge variant={variant}>{STOCK_RECEIPT_STATUS_LABELS[status]}</Badge>
}

export function ReceiptsPage({ filters, onSearch }: { filters: SearchReceiptsInput; onSearch: (f: SearchReceiptsInput) => void }) {
  const { data, isPending, isError, isPlaceholderData } = useQuery(receiptsQueryOptions(filters))
  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ ...filters, q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters, onSearch])

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Entradas</h1>
          <p className="text-muted-foreground">Mercancía recibida. Un borrador no suma existencias hasta aplicarlo.</p>
        </div>
        <Button asChild>
          <Link to="/receipts/new">
            <Plus aria-hidden /> Nueva entrada
          </Link>
        </Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="relative w-full max-w-md">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar entradas"
            placeholder="Folio, proveedor o factura…"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="Estado"
          className="w-44"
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
      <div className="rounded-lg border bg-background">
        <Table className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <TableHeader>
            <TableRow>
              <TableHead>Folio</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>Factura</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Total con IVA</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={6}>Cargando…</MessageRow>
            ) : isError ? (
              <MessageRow columns={6}>No se pudieron cargar las entradas.</MessageRow>
            ) : data.items.length === 0 ? (
              <MessageRow columns={6}>No hay entradas.</MessageRow>
            ) : (
              data.items.map((r: ReceiptSummary) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Link to="/receipts/$receiptId" params={{ receiptId: r.id }} className="font-mono font-medium hover:underline">
                      {formatReceiptNumber(r.number)}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDay(r.receivedOn)}</TableCell>
                  <TableCell>
                    {r.supplier.name}
                    {r.paymentTerms === 'credit' ? <span className="ml-2 text-xs text-muted-foreground">crédito</span> : null}
                  </TableCell>
                  <TableCell>{r.supplierInvoice ?? '—'}</TableCell>
                  <TableCell>
                    <ReceiptStatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(r.purchaseTotal)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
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

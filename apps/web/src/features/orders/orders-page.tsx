import { ORDER_PAGE_SIZES, ORDER_STATUS_LABELS, ORDER_STATUSES, ORDERS_PER_PAGE, type SearchOrdersInput } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Pager } from '@/components/pager'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ordersQueryOptions } from './api'
import { OrdersTable } from './orders-table'

const ALL = 'all'

export function OrdersPage({
  filters,
  onSearch,
}: {
  filters: SearchOrdersInput
  onSearch: (b: SearchOrdersInput) => void
}) {
  const { data, status, isPlaceholderData } = useQuery(ordersQueryOptions(filters))

  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ ...filters, q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters, onSearch])

  const filtered = !!(filters.q || filters.status)

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Órdenes de servicio</h1>
          <p className="text-muted-foreground">Busca por folio, placas, número de serie, vehículo o cliente.</p>
        </div>
        <Button asChild>
          <Link to="/orders/new">
            <Plus aria-hidden /> Nuevo
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative w-full max-w-md">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar órdenes"
            placeholder="Buscar…"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        </div>
        <Select
          value={filters.status ?? ALL}
          onValueChange={(v) =>
            onSearch({ ...filters, status: v === ALL ? undefined : (v as SearchOrdersInput['status']), page: undefined })
          }
        >
          <SelectTrigger className="w-44" aria-label="Filtrar por estado">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los estados</SelectItem>
            {ORDER_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <OrdersTable
        items={data?.items}
        status={status}
        dimmed={isPlaceholderData}
        emptyMessage={filtered ? 'Ninguna orden coincide con la búsqueda.' : 'Todavía no hay órdenes.'}
      />

      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['orden', 'órdenes']}
          onPage={(p) => onSearch({ ...filters, page: p > 1 ? p : undefined })}
          perPageOptions={ORDER_PAGE_SIZES}
          onPerPage={(n) => onSearch({ ...filters, perPage: n === ORDERS_PER_PAGE ? undefined : n, page: undefined })}
        />
      ) : null}
    </div>
  )
}

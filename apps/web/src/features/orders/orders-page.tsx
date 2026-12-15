import { ORDER_STATUS_LABELS, ORDER_STATUSES, type SearchOrdersInput } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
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

  const page = data?.page ?? 1
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1
  const filtered = !!(filters.q || filters.status)

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Órdenes de servicio</h1>
          <p className="text-muted-foreground">Busca por folio, placas, vehículo o cliente.</p>
        </div>
        <Button asChild>
          <Link to="/orders/new">
            <Plus aria-hidden /> Recibir vehículo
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

      {data && data.total > 0 ? (
        <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
          <span>
            {data.total === 1 ? '1 orden' : `${data.total} órdenes`}
            {totalPages > 1 ? ` · página ${page} de ${totalPages}` : null}
          </span>
          {totalPages > 1 ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => onSearch({ ...filters, page: page - 1 > 1 ? page - 1 : undefined })}
              >
                <ChevronLeft aria-hidden /> Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => onSearch({ ...filters, page: page + 1 })}
              >
                Siguiente <ChevronRight aria-hidden />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

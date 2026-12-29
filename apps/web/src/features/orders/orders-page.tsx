import { ORDER_PAGE_SIZES, ORDER_STATUS_LABELS, ORDER_STATUSES, ORDERS_PER_PAGE, type SearchOrdersInput } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { EmptyState } from '@/components/empty-state'
import { Pager } from '@/components/pager'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ordersQueryOptions } from './api'
import { OrdersTable } from './orders-table'

const ALL = 'all'
const isTouch = () => window.matchMedia?.('(width < 40rem), (pointer: coarse)').matches ?? false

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
    // En celular, "Recibir vehículo" queda fijo abajo: se le deja su espacio.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 max-sm:pb-24">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Órdenes</h1>
        <div className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:border-t max-sm:bg-background max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button className="max-sm:w-full" asChild>
            <Link to="/orders/new">
              <Plus aria-hidden /> Recibir vehículo
            </Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar órdenes"
            placeholder="Folio, placas, vehículo o cliente"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            // En celular no: se abriría el teclado encima de la lista.
            autoFocus={!isTouch()}
          />
        </div>
        <Select
          value={filters.status ?? ALL}
          onValueChange={(v) =>
            onSearch({ ...filters, status: v === ALL ? undefined : (v as SearchOrdersInput['status']), page: undefined })
          }
        >
          <SelectTrigger className="w-44 max-sm:w-full" aria-label="Filtrar por estado">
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
        emptyMessage={
          filtered ? (
            <EmptyState
              title="Ninguna orden coincide con la búsqueda."
              action={
                <Button variant="outline" onClick={() => onSearch({ perPage: filters.perPage })}>
                  Quitar búsqueda
                </Button>
              }
            />
          ) : (
            <EmptyState title="Todavía no hay órdenes.">Aquí aparecen los vehículos que recibas.</EmptyState>
          )
        }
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

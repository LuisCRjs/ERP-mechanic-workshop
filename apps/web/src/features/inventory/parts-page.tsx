import { formatMoney, type PartSummary, type SearchPartsInput, can } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Link2, Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { DataList, InRows, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { FilterToggle } from '@/components/filter-toggle'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { categoriesQueryOptions, partsQueryOptions, useLinkEquivalents } from './api'
import { StockText } from './stock-text'

const partLabel = (p: PartSummary) => [p.brand?.name, p.partNumber].filter(Boolean).join(' ') || p.name

export function PartsPage({ filters, onSearch }: { filters: SearchPartsInput; onSearch: (f: SearchPartsInput) => void }) {
  const me = useCurrentUser()
  const showPrices = can(me.role, 'prices.see')
  const canEdit = can(me.role, 'inventory.edit')
  const { data, status, isPlaceholderData } = useQuery(partsQueryOptions(filters))
  const { data: categories = [] } = useQuery(categoriesQueryOptions)
  const onText = useCallback((q: string | undefined) => onSearch({ ...filters, q, page: undefined }), [filters, onSearch])

  // Selección para marcar equivalentes en lote (se conserva entre búsquedas).
  const [selected, setSelected] = useState<Map<string, string>>(new Map())
  // En celular las casillas solo aparecen al tocar "Elegir".
  const [picking, setPicking] = useState(false)
  const link = useLinkEquivalents()
  const toggle = (p: PartSummary) =>
    setSelected((m) => {
      const next = new Map(m)
      if (!next.delete(p.id)) next.set(p.id, partLabel(p))
      return next
    })
  const clear = () => {
    setSelected(new Map())
    setPicking(false)
  }

  const filtered = !!(filters.q || filters.categoryId || filters.belowMin || filters.active === false)

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Refacciones</h1>
          <p className="text-muted-foreground">Busca por nombre, marca, código o número de parte.</p>
        </div>
        {canEdit ? (
          <Button className="max-sm:w-full" asChild>
            <Link to="/parts/new">
              <Plus aria-hidden /> Nueva refacción
            </Link>
          </Button>
        ) : null}
      </div>

      {/* Es contenedor para que "Elegir" salga justo cuando la lista se ve como renglones. */}
      <div className="@container/filters">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <SearchBox label="Buscar refacciones" placeholder="gp-153, filtro, 15208…" value={filters.q} onSearch={onText} autoFocus />
          <NativeSelect
            aria-label="Categoría"
            className="sm:w-52"
            value={filters.categoryId ?? ''}
            onChange={(e) => onSearch({ ...filters, categoryId: e.target.value || undefined, page: undefined })}
          >
            <option value="">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <FilterToggle pressed={!!filters.belowMin} onChange={(on) => onSearch({ ...filters, belowMin: on || undefined, page: undefined })}>
            Queda poco
          </FilterToggle>
          <FilterToggle
            pressed={filters.active === false}
            onChange={(on) => onSearch({ ...filters, active: on ? false : undefined, page: undefined })}
          >
            Dadas de baja
          </FilterToggle>
          {canEdit ? (
            <FilterToggle className="@2xl/filters:hidden" pressed={picking} onChange={(on) => (on ? setPicking(true) : clear())}>
              Elegir
            </FilterToggle>
          ) : null}
        </div>
      </div>

      <DataList
        label="Refacciones"
        rows={data?.items}
        rowKey={(p) => p.id}
        status={status}
        errorMessage="No se pudieron cargar las refacciones."
        dimmed={isPlaceholderData}
        selected={(p) => selected.has(p.id)}
        empty={
          filtered ? (
            <EmptyState
              title={filters.q ? `Nada coincide con “${filters.q}”` : 'No hay refacciones con ese filtro'}
              action={
                <Button variant="outline" onClick={() => onSearch({})}>
                  Quitar filtros
                </Button>
              }
            >
              {filters.q ? 'Prueba con otra palabra o con el número de parte.' : null}
            </EmptyState>
          ) : (
            <EmptyState
              title="Todavía no hay refacciones"
              action={
                canEdit ? (
                  <Button variant="outline" asChild>
                    <Link to="/receipts/new">Registrar una entrada</Link>
                  </Button>
                ) : null
              }
            >
              {canEdit ? 'Agrega la primera o carga la factura de una compra.' : null}
            </EmptyState>
          )
        }
        columns={[
          canEdit && {
            header: 'Elegir',
            hideHeader: true,
            slot: 'select',
            className: picking ? undefined : '@max-2xl/list:hidden',
            cell: (p) => (
              <label className="-my-1.5 -ml-2 grid size-8 place-items-center @max-2xl/list:-ml-3 @max-2xl/list:size-11">
                <input
                  type="checkbox"
                  className="size-4 accent-primary @max-2xl/list:size-5"
                  aria-label={`Elegir ${p.name} ${p.code}`}
                  checked={selected.has(p.id)}
                  onChange={() => toggle(p)}
                />
              </label>
            ),
          },
          {
            header: 'Refacción',
            slot: 'title',
            cell: (p) => (
              <>
                <Link to="/parts/$partId" params={{ partId: p.id }} className={rowLinkClass}>
                  {p.name}
                </Link>
                {p.brand || p.partNumber ? <SubLine>{[p.brand?.name, p.partNumber].filter(Boolean).join(' · ')}</SubLine> : null}
              </>
            ),
          },
          { header: 'Código', slot: 'hidden', className: 'font-mono text-muted-foreground', cell: (p) => p.code },
          {
            header: 'Ubicación',
            slot: 'detail',
            cell: (p) =>
              p.shelfLocation ? (
                <>
                  <InRows>Ubicación </InRows>
                  {p.shelfLocation}
                </>
              ) : null,
          },
          { header: 'Hay', slot: showPrices ? 'side' : 'amount', align: 'right', cell: (p) => <StockText part={p} /> },
          showPrices && { header: 'Precio', slot: 'amount', align: 'right', cell: (p) => (p.price ? formatMoney(p.price) : 'Sin precio') },
        ]}
      />

      {selected.size > 0 ? (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 shadow-lg">
          <span className="min-w-0 text-sm wrap-anywhere max-sm:w-full">
            <span className="font-medium">
              {selected.size} {selected.size === 1 ? 'elegida' : 'elegidas'}
            </span>{' '}
            <span className="text-muted-foreground">{[...selected.values()].join(' · ')}</span>
          </span>
          <div className="flex gap-2 max-sm:w-full">
            <Button variant="outline" className="max-sm:flex-1" onClick={clear}>
              Quitar
            </Button>
            <Button
              className="max-sm:flex-1"
              disabled={selected.size < 2 || link.isPending}
              onClick={() =>
                link.mutate([...selected.keys()], {
                  onSuccess: () => {
                    toast.success(`${selected.size} refacciones quedaron como equivalentes`)
                    clear()
                  },
                  onError: (e) => toast.error(readApiError(e).message),
                })
              }
            >
              <Link2 aria-hidden /> Son equivalentes
            </Button>
          </div>
        </div>
      ) : null}

      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['refacción', 'refacciones']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}
    </div>
  )
}

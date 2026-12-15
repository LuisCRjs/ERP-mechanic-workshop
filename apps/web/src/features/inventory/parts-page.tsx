import { formatMoney, formatQuantity, isBelowMin, PART_UNIT_LABELS, type SearchPartsInput } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Link2, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { readApiError } from '@/lib/api'
import { useEffect, useState } from 'react'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/session'
import { categoriesQueryOptions, partsQueryOptions, useLinkEquivalents } from './api'
import { canEditInventory, canSeePrices } from './permissions'

/** Existencia con aviso si está bajo mínimo o en negativo. */
export function StockCell({ stock, minStock }: { stock: string; minStock: string | null }) {
  const negative = Number(stock) < 0
  return (
    <span className={`tabular-nums ${negative ? 'font-medium text-destructive' : ''}`}>
      {formatQuantity(stock)}
      {negative ? (
        <Badge variant="destructive" className="ml-2">
          Negativa
        </Badge>
      ) : isBelowMin({ stock, minStock }) ? (
        <Badge variant="outline" className="ml-2 border-amber-500 text-amber-700">
          Bajo mínimo
        </Badge>
      ) : null}
    </span>
  )
}

export function PartsPage({ filters, onSearch }: { filters: SearchPartsInput; onSearch: (f: SearchPartsInput) => void }) {
  const me = useCurrentUser()
  const showPrices = canSeePrices(me.role)
  const { data, isPending, isError, isPlaceholderData } = useQuery(partsQueryOptions(filters))
  const { data: categories = [] } = useQuery(categoriesQueryOptions)

  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ ...filters, q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters, onSearch])

  const canEdit = canEditInventory(me.role)
  const columns = (showPrices ? 6 : 5) + (canEdit ? 1 : 0)
  // Selección para marcar equivalentes en lote (se conserva entre búsquedas).
  const [selected, setSelected] = useState<Map<string, string>>(new Map())
  const link = useLinkEquivalents()
  const toggle = (id: string, label: string) =>
    setSelected((m) => {
      const next = new Map(m)
      if (next.has(id)) next.delete(id)
      else next.set(id, label)
      return next
    })

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Refacciones</h1>
          <p className="text-muted-foreground">Busca por código, número de parte, número original, nombre o marca.</p>
        </div>
        {canEdit ? (
          <Button asChild>
            <Link to="/parts/new">
              <Plus aria-hidden /> Nueva refacción
            </Link>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-md">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar refacciones"
            placeholder="gp-153, filtro, 15208…"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        </div>
        <NativeSelect
          aria-label="Categoría"
          className="w-48"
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
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!filters.belowMin}
            onChange={(e) => onSearch({ ...filters, belowMin: e.target.checked || undefined, page: undefined })}
          />
          Bajo mínimo
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filters.active === false}
            onChange={(e) => onSearch({ ...filters, active: e.target.checked ? false : undefined, page: undefined })}
          />
          Inactivas
        </label>
      </div>

      <div className="rounded-lg border bg-background">
        <Table className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <TableHeader>
            <TableRow>
              {canEdit ? (
                <TableHead className="w-10">
                  <span className="sr-only">Elegir</span>
                </TableHead>
              ) : null}
              <TableHead>Código</TableHead>
              <TableHead>Refacción</TableHead>
              <TableHead>Ubicación</TableHead>
              <TableHead className="text-right">Existencia</TableHead>
              <TableHead>Unidad</TableHead>
              {showPrices ? <TableHead className="text-right">Precio</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={columns}>Cargando…</MessageRow>
            ) : isError ? (
              <MessageRow columns={columns}>No se pudieron cargar las refacciones.</MessageRow>
            ) : data.items.length === 0 ? (
              <MessageRow columns={columns}>
                {filters.q ? `Ninguna refacción coincide con “${filters.q}”.` : 'No hay refacciones.'}
              </MessageRow>
            ) : (
              data.items.map((p) => (
                <TableRow key={p.id} data-state={selected.has(p.id) ? 'selected' : undefined}>
                  {canEdit ? (
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Elegir ${p.code}`}
                        checked={selected.has(p.id)}
                        onChange={() => toggle(p.id, [p.brand?.name, p.partNumber].filter(Boolean).join(' ') || p.name)}
                      />
                    </TableCell>
                  ) : null}
                  <TableCell className="font-mono text-xs whitespace-nowrap">{p.code}</TableCell>
                  <TableCell>
                    <Link to="/parts/$partId" params={{ partId: p.id }} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {[p.brand?.name, p.partNumber].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </TableCell>
                  <TableCell>{p.shelfLocation ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <StockCell stock={p.stock} minStock={p.minStock} />
                  </TableCell>
                  <TableCell>{PART_UNIT_LABELS[p.unit]}</TableCell>
                  {showPrices ? (
                    <TableCell className="text-right tabular-nums">{p.price ? formatMoney(p.price) : '—'}</TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {selected.size > 0 ? (
        <div className="sticky bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3 shadow-lg">
          <span className="text-sm">
            {selected.size} elegidas: <span className="text-muted-foreground">{[...selected.values()].join(' · ')}</span>
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Map())}>
              Quitar selección
            </Button>
            <Button
              size="sm"
              disabled={selected.size < 2 || link.isPending}
              onClick={() =>
                link.mutate([...selected.keys()], {
                  onSuccess: () => {
                    toast.success(`${selected.size} refacciones marcadas como equivalentes`)
                    setSelected(new Map())
                  },
                  onError: (e) => toast.error(readApiError(e).message),
                })
              }
            >
              <Link2 aria-hidden /> Marcar como equivalentes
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

export function MessageRow({ columns, children }: { columns: number; children: React.ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className="h-24 text-center text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  )
}

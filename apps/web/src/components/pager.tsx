import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/native-select'
import { cn } from '@/lib/utils'

/**
 * Páginas a mostrar: siempre la primera y la última, la actual y sus vecinas;
 * lo demás se resume con "…". Ej. página 6 de 48 → 1 … 5 6 7 … 48.
 */
export function pageItems(page: number, pages: number): (number | 'gap')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  // En las orillas se muestran 5 seguidas para que el bloque no cambie de ancho.
  const from = Math.max(2, Math.min(page - 1, pages - 4))
  const to = Math.min(pages - 1, Math.max(page + 1, 5))
  const items: (number | 'gap')[] = [1]
  if (from > 2) items.push('gap')
  for (let p = from; p <= to; p++) items.push(p)
  if (to < pages - 1) items.push('gap')
  items.push(pages)
  return items
}

/** Total, páginas numeradas y (opcional) filas por página, debajo de una tabla paginada. */
export function Pager({
  total,
  page,
  perPage,
  noun,
  onPage,
  perPageOptions,
  onPerPage,
}: {
  total: number
  page: number
  perPage: number
  /** Singular y plural: ["refacción", "refacciones"]. */
  noun: [string, string]
  onPage: (page: number) => void
  /** Con `onPerPage`, se puede elegir cuántas filas ver. */
  perPageOptions?: readonly number[]
  onPerPage?: (perPage: number) => void
}) {
  if (total === 0) return null
  const pages = Math.max(1, Math.ceil(total / perPage))
  const first = (page - 1) * perPage + 1
  const last = Math.min(total, page * perPage)
  const showPerPage = !!(onPerPage && perPageOptions && total > perPageOptions[0]!)

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="tabular-nums">
          {pages > 1
            ? `${first}–${last} de ${total} ${noun[1]}`
            : total === 1
              ? `1 ${noun[0]}`
              : `${total} ${noun[1]}`}
        </span>
        {showPerPage ? (
          <label className="flex items-center gap-2">
            <NativeSelect
              aria-label="Filas por página"
              className="h-8 w-auto py-0"
              value={perPage}
              onChange={(e) => onPerPage(Number(e.target.value))}
            >
              {perPageOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
            por página
          </label>
        ) : null}
      </div>

      {pages > 1 ? (
        <nav aria-label="Páginas" className="flex items-center gap-1">
          <PageButton label="Primera página" disabled={page <= 1} onClick={() => onPage(1)}>
            <ChevronsLeft aria-hidden />
          </PageButton>
          <PageButton label="Página anterior" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft aria-hidden />
          </PageButton>
          {pageItems(page, pages).map((item, i) =>
            item === 'gap' ? (
              <span key={`gap-${i}`} className="w-6 text-center" aria-hidden>
                …
              </span>
            ) : (
              <Button
                key={item}
                variant={item === page ? 'default' : 'ghost'}
                size="sm"
                className={cn('min-w-8 px-2 tabular-nums', item !== page && 'text-foreground')}
                aria-label={`Página ${item}`}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => item !== page && onPage(item)}
              >
                {item}
              </Button>
            ),
          )}
          <PageButton label="Página siguiente" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <ChevronRight aria-hidden />
          </PageButton>
          <PageButton label="Última página" disabled={page >= pages} onClick={() => onPage(pages)}>
            <ChevronsRight aria-hidden />
          </PageButton>
        </nav>
      ) : null}
    </div>
  )
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button variant="outline" size="icon" className="size-8" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}

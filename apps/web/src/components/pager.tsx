import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Total y botones de página, debajo de una tabla paginada. */
export function Pager({
  total,
  page,
  perPage,
  noun,
  onPage,
}: {
  total: number
  page: number
  perPage: number
  /** Singular y plural: ["refacción", "refacciones"]. */
  noun: [string, string]
  onPage: (page: number) => void
}) {
  if (total === 0) return null
  const pages = Math.max(1, Math.ceil(total / perPage))
  return (
    <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
      <span>
        {total === 1 ? `1 ${noun[0]}` : `${total} ${noun[1]}`}
        {pages > 1 ? ` · página ${page} de ${pages}` : null}
      </span>
      {pages > 1 ? (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft aria-hidden /> Anterior
          </Button>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            Siguiente <ChevronRight aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  )
}

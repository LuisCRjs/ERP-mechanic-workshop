import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/*
 * La única lista del sistema: tabla cuando hay lugar (unos 670 px o más) y, si no,
 * renglones con el dato principal y el importe arriba y el detalle en gris
 * debajo. Decide el ancho de la lista, no el de la pantalla, así que sirve
 * igual dentro de una ficha o una pestaña. Es un solo HTML: nada se repite.
 */

/** Dónde queda la columna cuando la lista se ve como renglones. */
export type DataListSlot =
  /** Dato principal, arriba a la izquierda. Lleva el enlace del renglón (`rowLinkClass`). */
  | 'title'
  /** Importe, arriba a la derecha. */
  | 'amount'
  /** Debajo del dato principal. */
  | 'detail'
  /** Debajo del importe. */
  | 'side'
  /** Más abajo, a todo lo ancho. Puede haber varias. */
  | 'extra'
  /** Casilla para elegir el renglón. */
  | 'select'
  /** Botones, a la derecha de todo. */
  | 'action'
  /** Solo se ve en la tabla. */
  | 'hidden'

export type DataListColumn<T> = {
  header: string
  slot: DataListSlot
  cell: (row: T) => ReactNode
  /** El encabezado solo lo oye quien usa lector de pantalla (casillas y botones). */
  hideHeader?: boolean
  align?: 'right'
  className?: string
}

const SLOTS: Record<DataListSlot, string> = {
  title: '@max-2xl/list:col-start-2 @max-2xl/list:row-start-1 @max-2xl/list:text-base',
  amount:
    'font-medium @max-2xl/list:col-start-3 @max-2xl/list:row-start-1 @max-2xl/list:pl-3 @max-2xl/list:text-right @max-2xl/list:text-base @max-2xl/list:whitespace-nowrap',
  detail: '@max-2xl/list:col-start-2 @max-2xl/list:row-start-2 @max-2xl/list:pt-0.5 @max-2xl/list:text-muted-foreground',
  side: '@max-2xl/list:col-start-3 @max-2xl/list:row-start-2 @max-2xl/list:pt-0.5 @max-2xl/list:pl-3 @max-2xl/list:text-right @max-2xl/list:text-muted-foreground',
  extra: '@max-2xl/list:col-start-2 @max-2xl/list:col-end-4 @max-2xl/list:pt-0.5 @max-2xl/list:text-left @max-2xl/list:text-muted-foreground @max-2xl/list:empty:hidden',
  select: 'w-12 @max-2xl/list:col-start-1 @max-2xl/list:row-start-1 @max-2xl/list:row-end-6 @max-2xl/list:w-auto @max-2xl/list:self-center @max-2xl/list:pr-2',
  action:
    'whitespace-nowrap @2xl/list:py-1.5 @2xl/list:text-right @max-2xl/list:col-start-4 @max-2xl/list:row-start-1 @max-2xl/list:row-end-6 @max-2xl/list:self-center @max-2xl/list:pl-3 @max-2xl/list:empty:hidden',
  hidden: '@max-2xl/list:hidden',
}

/**
 * Para el enlace o botón del dato principal: abre desde cualquier parte del renglón.
 * Los demás enlaces y botones del renglón quedan por encima, nunca dentro de él.
 */
export const rowLinkClass =
  'row-link text-left font-semibold outline-none after:absolute after:inset-0 focus-visible:after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring focus-visible:after:ring-inset'

/** Lo que solo se ve cuando la lista es tabla. */
export function InTable({ className, ...props }: ComponentProps<'span'>) {
  return <span className={cn('@max-2xl/list:hidden', className)} {...props} />
}

/** Lo que solo se ve cuando la lista son renglones (ej. la etiqueta que en la tabla da el encabezado). */
export function InRows({ className, ...props }: ComponentProps<'span'>) {
  return <span className={cn('@2xl/list:hidden', className)} {...props} />
}

/** Segunda línea en gris dentro de una celda. */
export function SubLine({ className, ...props }: ComponentProps<'span'>) {
  return <span className={cn('block text-sm font-normal text-muted-foreground', className)} {...props} />
}

export function DataList<T>({
  label,
  columns,
  rows,
  rowKey,
  status = 'success',
  errorMessage = 'No se pudo cargar la lista.',
  empty,
  dimmed,
  rowClassName,
  selected,
  footer,
  plain,
}: {
  /** Nombre de la lista para quien usa lector de pantalla. */
  label: string
  /** `false` quita la columna (permisos, dentro de una ficha…). */
  columns: (DataListColumn<T> | false | null | undefined)[]
  rows: readonly T[] | undefined
  rowKey: (row: T) => string
  status?: 'pending' | 'error' | 'success'
  errorMessage?: string
  /** Qué se ve sin renglones; normalmente `EmptyState`. */
  empty: ReactNode
  /** Mientras llegan los resultados de otra búsqueda. */
  dimmed?: boolean
  rowClassName?: (row: T) => string | undefined
  selected?: (row: T) => boolean
  /** Totales, debajo de los renglones. */
  footer?: ReactNode
  /** Sin borde ni fondo propios: para usarla dentro de una tarjeta. */
  plain?: boolean
}) {
  if (status === 'pending') return <ListMessage>Cargando…</ListMessage>
  if (status === 'error' || !rows) {
    return (
      <ListMessage role="alert" className="text-destructive">
        {errorMessage}
      </ListMessage>
    )
  }
  if (rows.length === 0) return typeof empty === 'string' ? <ListMessage>{empty}</ListMessage> : empty

  const shown = columns.filter((c) => !!c)
  return (
    <div className={cn('@container/list min-w-0', plain ? 'border-t' : 'overflow-x-auto rounded-xl border bg-card shadow-xs', dimmed && 'opacity-60 transition-opacity')}>
      {/* Los roles van escritos: al cambiar `display`, algunos navegadores dejan de anunciar la tabla. */}
      <table role="table" aria-label={label} className="w-full text-sm @max-2xl/list:block">
        <thead role="rowgroup" className="@max-2xl/list:sr-only">
          <tr role="row" className="border-b">
            {shown.map((c) => (
              <th
                key={c.header}
                role="columnheader"
                scope="col"
                className={cn(
                  'h-11 px-3 text-left font-medium whitespace-nowrap text-muted-foreground first:pl-5 last:pr-5',
                  c.align === 'right' && 'text-right',
                  c.slot === 'select' && 'w-12',
                )}
              >
                {c.hideHeader ? <span className="sr-only">{c.header}</span> : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y @max-2xl/list:block">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              role="row"
              data-state={selected?.(row) ? 'selected' : undefined}
              className={cn(
                'relative transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted/50',
                '@max-2xl/list:grid @max-2xl/list:min-h-16 @max-2xl/list:grid-cols-[auto_minmax(0,1fr)_auto_auto] @max-2xl/list:content-center @max-2xl/list:items-baseline @max-2xl/list:px-4 @max-2xl/list:py-3',
                rowClassName?.(row),
              )}
            >
              {shown.map((c) => (
                <td
                  key={c.header}
                  role="cell"
                  className={cn(
                    '[&_:is(a,button,label):not(.row-link)]:relative [&_:is(a,button,label):not(.row-link)]:z-10',
                    'wrap-break-word @max-2xl/list:wrap-anywhere @2xl/list:px-3 @2xl/list:py-3 @2xl/list:align-top @2xl/list:first:pl-5 @2xl/list:last:pr-5',
                    c.align === 'right' && 'tabular-nums @2xl/list:text-right @2xl/list:whitespace-nowrap',
                    SLOTS[c.slot],
                    c.className,
                  )}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {footer ? <div className="border-t px-4 py-3 text-sm @2xl/list:px-5">{footer}</div> : null}
    </div>
  )
}

function ListMessage({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-xl border bg-card px-6 py-10 text-center text-sm text-muted-foreground shadow-xs', className)} {...props} />
}

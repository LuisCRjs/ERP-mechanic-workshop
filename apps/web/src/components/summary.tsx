import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Totales de una pantalla en una sola tarjeta con divisiones; en celular, el primero ocupa todo el ancho. */
export function Summary({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    // Las líneas son el fondo que se ve por el espacio de 1 px.
    <div className="grid gap-px overflow-hidden rounded-xl border bg-border shadow-xs">
      <dl className="grid grid-cols-2 gap-px max-sm:*:first:col-span-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">{children}</dl>
      {note ? <p className="bg-card px-4 py-3 text-sm text-muted-foreground sm:px-5">{note}</p> : null}
    </div>
  )
}

/** Un total. `danger` lo pinta en rojo: pásalo solo si de verdad hay algo vencido. */
export function SummaryItem({
  label,
  value,
  detail,
  danger,
  muted,
}: {
  label: string
  value: string
  detail?: ReactNode
  danger?: boolean
  muted?: boolean
}) {
  return (
    <div className="grid grow content-start gap-0.5 bg-card px-4 py-3 sm:px-5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('text-xl font-semibold tabular-nums wrap-anywhere', danger && 'text-destructive', muted && 'text-muted-foreground')}>{value}</dd>
      {detail ? <dd className="text-sm text-muted-foreground">{detail}</dd> : null}
    </div>
  )
}

/** Subtotal, IVA y total debajo de los renglones de un documento. */
export function Totals({ rows }: { rows: { label: string; value: string; strong?: boolean }[] }) {
  return (
    <dl className="ml-auto grid w-full max-w-xs gap-1.5">
      {rows.map((r) => (
        <div key={r.label} className={cn('flex justify-between gap-4', r.strong && 'font-semibold')}>
          <dt className={r.strong ? undefined : 'text-muted-foreground'}>{r.label}</dt>
          <dd className="tabular-nums">{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

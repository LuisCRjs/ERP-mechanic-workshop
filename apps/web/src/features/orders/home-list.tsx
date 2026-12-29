import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** Una lista de Inicio: título con su ícono, cuántas hay y los renglones. */
export function HomeList({
  title,
  icon: Icon,
  tone = '',
  count,
  empty,
  children,
}: {
  title: string
  icon: LucideIcon
  tone?: string
  count: number
  /** Qué decir sin renglones; sin texto, la lista no se muestra. */
  empty?: string
  children: ReactNode
}) {
  if (!count && !empty) return null
  return (
    <section aria-label={title} className="grid grid-cols-[minmax(0,1fr)] content-start gap-2">
      <h2 className="flex items-center gap-2 font-semibold">
        <Icon className={`size-4 shrink-0 ${tone}`} aria-hidden />
        <span>
          {title} <span className="font-normal text-muted-foreground">({count})</span>
        </span>
      </h2>
      {count ? (
        <ul className="grid divide-y overflow-hidden rounded-xl border bg-card shadow-xs">{children}</ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  )
}

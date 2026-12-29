import type { ReactNode } from 'react'

/** Lista vacía: qué va ahí y, si toca, el botón para empezar o para quitar la búsqueda. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-1 rounded-xl border bg-card px-6 py-10 text-center shadow-xs">
      <p className="font-semibold wrap-anywhere">{title}</p>
      {children ? <p className="max-w-[44ch] text-sm text-pretty text-muted-foreground">{children}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  )
}

import { FUEL_LEVEL_LABELS, type Order } from '@erp/shared'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

type Details = Pick<Order, 'fuelLevel' | 'belongings' | 'otherBelongings' | 'damageNotes'>

/** Resumen de una línea para la sección contraída: "Gasolina 1/2 · 3 objetos · con daños". */
export function receptionSummary({ fuelLevel, belongings, otherBelongings, damageNotes }: Details) {
  const objects = belongings.length + (otherBelongings ? 1 : 0)
  const parts = [
    fuelLevel ? `Gasolina ${FUEL_LEVEL_LABELS[fuelLevel]}` : null,
    objects ? (objects === 1 ? '1 objeto' : `${objects} objetos`) : null,
    damageNotes ? 'con daños anotados' : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Sin datos'
}

/** Sección que se despliega y contrae (gasolina, inventario y daños). */
export function CollapsibleSection({
  title,
  summary,
  open,
  onOpenChange,
  children,
}: {
  title: string
  summary: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <details
      open={open}
      onToggle={(e) => onOpenChange(e.currentTarget.open)}
      className="group rounded-xl border bg-card text-card-foreground shadow-sm"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-6 py-4 select-none [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
        <span className="font-semibold">{title}</span>
        <span className="ml-auto truncate text-sm text-muted-foreground">{summary}</span>
      </summary>
      <div className="border-t px-6 py-4">{children}</div>
    </details>
  )
}

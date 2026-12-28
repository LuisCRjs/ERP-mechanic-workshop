import {
  INSPECTION_AREAS,
  INSPECTION_POINTS,
  INSPECTION_RESULT_LABELS,
  INSPECTION_RESULTS,
  type InspectionEntry,
  type InspectionResult,
  type WorkOrderDetail,
} from '@erp/shared'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { RESULT_CLASS } from '@/features/orders/work-tracking'
import { readApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useSetInspection } from './api'

/** Lista de revisión: cada toque se guarda solo. Opcional; se abre al necesitarla. */
export function InspectionSection({ order, editable }: { order: WorkOrderDetail; editable: boolean }) {
  const byPoint = new Map(order.inspection.map((e) => [e.point, e]))
  return (
    <details className="group">
      <summary className="cursor-pointer rounded-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Lista de revisión{' '}
        <span className="font-normal text-muted-foreground">
          ({order.inspection.length} de {INSPECTION_POINTS.length})
        </span>
      </summary>
      <div className="mt-4 grid gap-6">
        {INSPECTION_AREAS.map((area) => (
          <section key={area.label} aria-label={area.label} className="grid gap-1">
            <h3 className="text-sm text-muted-foreground">{area.label}</h3>
            <ul className="grid divide-y rounded-md border">
              {Object.entries(area.points).map(([point, label]) => (
                <Point key={point} orderId={order.id} point={point} label={label} entry={byPoint.get(point)} editable={editable} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  )
}

function Point({
  orderId,
  point,
  label,
  entry,
  editable,
}: {
  orderId: string
  point: string
  label: string
  entry?: InspectionEntry
  editable: boolean
}) {
  const save = useSetInspection(orderId)
  const [note, setNote] = useState(entry?.note ?? '')
  useEffect(() => setNote(entry?.note ?? ''), [entry?.note])
  const send = (result: InspectionResult | null, text: string) =>
    save.mutate({ point, result, note: text }, { onError: (err) => toast.error(readApiError(err).message) })
  // Mientras se guarda, se ve lo que se acaba de tocar.
  const result = save.isPending ? save.variables.result : (entry?.result ?? null)

  return (
    <li className="grid gap-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{label}</span>
        <div role="group" aria-label={label} className="flex gap-1">
          {INSPECTION_RESULTS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={result === r}
              disabled={!editable || save.isPending}
              className={cn(
                'h-10 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                result === r ? cn('border-current bg-muted font-medium', RESULT_CLASS[r]) : 'text-muted-foreground',
              )}
              // Tocar el que ya está marcado lo quita.
              onClick={() => send(result === r ? null : r, note)}
            >
              {INSPECTION_RESULT_LABELS[r]}
            </button>
          ))}
        </div>
      </div>
      {entry && entry.result !== 'good' ? (
        <Input
          aria-label={`Nota de ${label}`}
          placeholder="Ej. Balatas al 20%"
          maxLength={300}
          value={note}
          disabled={!editable}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note.trim() !== (entry.note ?? '') && send(entry.result, note)}
        />
      ) : null}
    </li>
  )
}

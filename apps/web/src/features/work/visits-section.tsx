import { formatOrderNumber, formatQuantity, type VehicleVisit } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { formatDateTime, formatMileage } from '@/features/orders/format'
import { InspectionWarnings } from '@/features/orders/work-tracking'
import { visitsQueryOptions } from './api'

/** Qué se le hizo antes al vehículo. Se consulta al abrirlo. */
export function VisitsSection({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false)
  const { data, isError } = useQuery({ ...visitsQueryOptions(orderId), enabled: open })
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer rounded-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Historial del vehículo
      </summary>
      <div className="mt-4 grid gap-5">
        {isError ? (
          <p className="text-sm text-destructive">No se pudo cargar el historial.</p>
        ) : !data ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Es su primera visita al taller.</p>
        ) : (
          data.map((v) => <Visit key={v.id} visit={v} />)
        )}
      </div>
    </details>
  )
}

function Visit({ visit: v }: { visit: VehicleVisit }) {
  const list = (kind: 'part' | 'labor') => v.items.filter((i) => i.kind === kind)
  return (
    <article className="grid gap-2 border-l-2 pl-4 text-sm" aria-label={formatOrderNumber(v.number)}>
      <p>
        <span className="font-medium">{formatDateTime(v.date)}</span>
        <span className="text-muted-foreground">
          , {formatMileage(v.mileage)}, <span className="font-mono">{formatOrderNumber(v.number)}</span>
        </span>
      </p>
      {v.reason ? <p className="whitespace-pre-line wrap-anywhere">{v.reason}</p> : null}
      {v.diagnosis ? <p className="whitespace-pre-line wrap-anywhere text-muted-foreground">Diagnóstico: {v.diagnosis}</p> : null}
      {v.items.length ? (
        <ul className="grid gap-0.5">
          {[...list('part'), ...list('labor')].map((i, n) => (
            <li key={n} className="wrap-anywhere">
              {i.description}
              {i.kind === 'part' ? <span className="text-muted-foreground"> × {formatQuantity(i.quantity)}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {v.warnings.length ? (
        <div className="grid gap-1">
          <p className="text-muted-foreground">Quedó señalado en esa revisión:</p>
          <InspectionWarnings entries={v.warnings} />
        </div>
      ) : null}
    </article>
  )
}

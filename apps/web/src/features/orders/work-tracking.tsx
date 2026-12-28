import {
  type FloorOrder,
  formatOrderNumber,
  formatWorked,
  INSPECTION_LABELS,
  INSPECTION_RESULT_LABELS,
  INSPECTION_RESULTS,
  type InspectionEntry,
  type InspectionResult,
  type OrderPhoto,
  PHOTO_STAGE_LABELS,
  PHOTO_STAGES,
  vehicleLabel,
  WORK_STOP_LABELS,
  type WorkTimer,
  workedSeconds,
  can,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'
import { floorQueryOptions, orderWorkQueryOptions, useDeleteOrderPhoto } from './api'
import { formatDateTime } from './format'

/*
 * Lo que registra el mecánico (tiempo, tareas, revisión y fotos), como se ve en
 * el mostrador. La vista del mecánico reutiliza el tiempo y las fotos.
 */

/** "Trabajando, lleva 1 h 20 min" o por qué está detenida. */
export function TimerText({ timer }: { timer: WorkTimer }) {
  const now = useNow()
  if (timer.stale) {
    return <span className="text-warning">Se quedó corriendo desde el {formatDateTime(timer.runningSince!)}</span>
  }
  const time = formatWorked(workedSeconds(timer, now))
  if (timer.runningSince) return <span className="text-success">Trabajando, lleva {time}</span>
  if (!timer.stop) return <span className="text-muted-foreground">Sin empezar</span>
  if (timer.stop.reason === 'finished') return <span className="text-muted-foreground">Tiempo trabajado: {time}</span>
  return (
    <span className="wrap-anywhere">
      <span className="text-warning">En pausa: {timer.stop.note ?? WORK_STOP_LABELS[timer.stop.reason]}</span>
      <span className="text-muted-foreground">. Lleva {time}</span>
    </span>
  )
}

export const RESULT_CLASS: Record<InspectionResult, string> = {
  good: 'text-success',
  soon: 'text-warning',
  urgent: 'text-destructive',
}

/** Lo que pide atención, primero lo urgente. */
export function InspectionWarnings({ entries }: { entries: InspectionEntry[] }) {
  const rows = [...entries]
    .filter((e) => e.result !== 'good')
    .sort((a, b) => INSPECTION_RESULTS.indexOf(b.result) - INSPECTION_RESULTS.indexOf(a.result))
  if (rows.length === 0) return null
  return (
    <ul className="grid gap-1 text-sm">
      {rows.map((e) => (
        <li key={e.point} className="wrap-anywhere">
          <span className={cn('font-medium', RESULT_CLASS[e.result])}>{INSPECTION_RESULT_LABELS[e.result]}:</span>{' '}
          {INSPECTION_LABELS[e.point] ?? e.point}
          {e.note ? <span className="text-muted-foreground">, {e.note}</span> : null}
        </li>
      ))}
    </ul>
  )
}

/** Fotos por etapa; al tocar una se ve grande y ahí mismo se borra. */
export function PhotoGrid({
  photos,
  src,
  canDelete,
  onDelete,
}: {
  photos: OrderPhoto[]
  src: (photo: OrderPhoto) => string
  canDelete: (photo: OrderPhoto) => boolean
  onDelete: (id: string) => Promise<unknown>
}) {
  const [open, setOpen] = useState<OrderPhoto | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const close = () => {
    setOpen(null)
    setConfirming(false)
  }
  async function remove() {
    setDeleting(true)
    try {
      await onDelete(open!.id)
      toast.success('Foto borrada')
      close()
    } catch (err) {
      toast.error(readApiError(err).message)
    }
    setDeleting(false)
  }
  return (
    <>
      {PHOTO_STAGES.map((stage) => {
        const rows = photos.filter((p) => p.stage === stage)
        if (rows.length === 0) return null
        return (
          <section key={stage} aria-label={`Fotos: ${PHOTO_STAGE_LABELS[stage]}`} className="grid gap-2">
            <h3 className="text-sm text-muted-foreground">{PHOTO_STAGE_LABELS[stage]}</h3>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {rows.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="block w-full overflow-hidden rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setOpen(p)}
                  >
                    <img
                      src={src(p)}
                      loading="lazy"
                      alt={`${PHOTO_STAGE_LABELS[stage]}, foto de ${p.author.name}`}
                      className="aspect-square w-full object-cover"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      <Dialog open={!!open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[95svh] overflow-y-auto sm:max-w-3xl">
          {open ? (
            <>
              <DialogHeader>
                <DialogTitle>{PHOTO_STAGE_LABELS[open.stage]}</DialogTitle>
                <DialogDescription>
                  {open.author.name}, {formatDateTime(open.createdAt)}
                </DialogDescription>
              </DialogHeader>
              <img src={src(open)} alt="" className="max-h-[70svh] w-full rounded-md object-contain" />
              {canDelete(open) ? (
                <DialogFooter>
                  {confirming ? (
                    <>
                      <p className="mr-auto self-center text-sm">No se puede recuperar.</p>
                      <Button variant="outline" className="max-sm:h-11" onClick={() => setConfirming(false)}>
                        Conservar
                      </Button>
                      <Button variant="destructive" className="max-sm:h-11" disabled={deleting} onClick={() => void remove()}>
                        {deleting ? 'Borrando…' : 'Sí, borrar foto'}
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" className="max-sm:h-11" onClick={() => setConfirming(true)}>
                      Borrar foto
                    </Button>
                  )}
                </DialogFooter>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Pestaña Trabajo del mostrador: tiempo, tareas, revisión y fotos del mecánico. */
export function OrderWorkPanel({ orderId, editable }: { orderId: string; editable: boolean }) {
  const me = useCurrentUser()
  const { data, isError } = useQuery(orderWorkQueryOptions(orderId))
  const removePhoto = useDeleteOrderPhoto(orderId)
  if (isError) return <p className="text-destructive">No se pudo cargar el trabajo del mecánico.</p>
  if (!data) return <p className="text-sm text-muted-foreground">Cargando…</p>
  const good = data.inspection.filter((e) => e.result === 'good').length
  return (
    <Card>
      <CardContent className="grid gap-8 md:grid-cols-2">
        <section className="grid content-start gap-3">
          <h2 className="font-semibold">Tiempo y tareas</h2>
          <p className="text-sm">
            <TimerText timer={data.timer} />
          </p>
          {data.tasks.length ? (
            <ul className="grid gap-1.5 text-sm">
              {data.tasks.map((t) => (
                <li key={t.id} className={cn('flex items-start gap-2', !t.done && 'text-muted-foreground')}>
                  <Check className={cn('mt-0.5 size-4 shrink-0', t.done ? 'text-success' : 'invisible')} aria-hidden />
                  <span className="wrap-anywhere">
                    {t.description}
                    {t.done ? <span className="sr-only"> (hecho)</span> : ' (pendiente)'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Todavía no hay trabajos en la cotización.</p>
          )}
        </section>
        <section className="grid content-start gap-3">
          <h2 className="font-semibold">Revisión</h2>
          {data.inspection.length ? (
            <>
              <InspectionWarnings entries={data.inspection} />
              {good ? (
                <p className="text-sm text-muted-foreground">
                  Bien:{' '}
                  {data.inspection
                    .filter((e) => e.result === 'good')
                    .map((e) => INSPECTION_LABELS[e.point] ?? e.point)
                    .join(', ')}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">El mecánico todavía no revisa el vehículo punto por punto.</p>
          )}
        </section>
        <section className="grid content-start gap-3 md:col-span-2">
          <h2 className="font-semibold">Fotos</h2>
          {data.photos.length ? (
            <PhotoGrid
              photos={data.photos}
              src={(p) => `/api/orders/${orderId}/photos/${p.id}`}
              canDelete={() => editable && can(me.role, 'orders.deletePhotos')}
              onDelete={removePhoto.mutateAsync}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Sin fotos.</p>
          )}
        </section>
      </CardContent>
    </Card>
  )
}

/** En Inicio: en qué va cada orden en proceso. */
export function FloorOrders() {
  const { data } = useQuery(floorQueryOptions)
  if (!data?.length) return null
  return (
    <section aria-label="En proceso" className="grid gap-3">
      <h2 className="font-semibold">
        En proceso <span className="font-normal text-muted-foreground">({data.length})</span>
      </h2>
      <ul className="grid divide-y rounded-lg border bg-background">
        {data.map((o) => (
          <FloorRow key={o.id} order={o} />
        ))}
      </ul>
    </section>
  )
}

function FloorRow({ order: o }: { order: FloorOrder }) {
  return (
    <li className="grid gap-1 p-4 text-sm md:grid-cols-[2fr_1fr_2fr_auto] md:items-center md:gap-4">
      <Link to="/orders/$orderId" params={{ orderId: o.id }} className="min-w-0 hover:underline">
        <span className="text-base font-medium">{vehicleLabel(o.vehicle)}</span>{' '}
        <span className="font-mono text-muted-foreground">
          {formatOrderNumber(o.number)} {o.vehicle.plates}
        </span>
      </Link>
      <span>{o.mechanic?.name ?? 'Sin mecánico'}</span>
      <TimerText timer={o.timer} />
      <span className="text-muted-foreground tabular-nums">
        {o.tasksTotal ? `${o.tasksDone} de ${o.tasksTotal} trabajos` : ''}
      </span>
    </li>
  )
}


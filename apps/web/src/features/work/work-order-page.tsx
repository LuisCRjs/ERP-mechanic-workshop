import {
  BELONGING_LABELS,
  formatOrderNumber,
  formatQuantity,
  isPartReady,
  isWorkEditable,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  statusChanges,
  vehicleLabel,
  type WorkItem,
  type WorkOrderDetail,
} from '@erp/shared'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatMileage } from '@/features/orders/format'
import { PartSituationText } from '@/features/orders/part-situation'
import { OrderStatusBadge } from '@/features/orders/status-badge'
import { DiagnosisForm, NotesSection } from '@/features/orders/work-sections'
import { readApiError } from '@/lib/api'
import { useAddWorkNote, useChangeWorkStatus, useSetTaskDone, useSetWorkDiagnosis, workKeys } from './api'
import { InspectionSection } from './inspection-section'
import { PhotosSection } from './photos-section'
import { VisitsSection } from './visits-section'
import { useSeenOrders } from './work-news'
import { WorkTimerBar } from './work-timer'
import { RequestedItems } from './requested-items'
import { RejectPartDialog } from './reject-part-dialog'

/** Botón y confirmación del siguiente paso, según el estado actual. */
const NEXT_STEP: Partial<Record<OrderStatus, { action: string; confirm: string }>> = {
  reception: { action: 'Empezar diagnóstico o revisión', confirm: 'La orden pasará a Diagnóstico.' },
  diagnosis: { action: 'Mandar a cotizar', confirm: 'El mostrador hará la cotización con tu diagnóstico y lo que pediste.' },
  approved: { action: 'Empezar trabajo', confirm: 'Empieza a contar tu tiempo. Si trabajabas en otra orden, esa queda en pausa.' },
  in_progress: {
    action: 'Terminar trabajo',
    confirm: 'La orden pasará a Terminada y sus refacciones saldrán del almacén.',
  },
}

const WAITING: Partial<Record<OrderStatus, string>> = {
  quote: 'Esperando la cotización y la autorización del cliente.',
  finished: 'Trabajo terminado. El mostrador la entrega.',
}

export function WorkOrderPage({ order }: { order: WorkOrderDetail }) {
  const [unsaved, setUnsaved] = useState(false)
  const markSeen = useSeenOrders((s) => s.markSeen)
  // Abierta, sus novedades ya se vieron.
  useEffect(() => markSeen(order), [markSeen, order])
  const setDiagnosis = useSetWorkDiagnosis(order.id)
  const addNote = useAddWorkNote(order.id)
  const editable = isWorkEditable(order.status)
  const { vehicle } = order
  const belongings = [...order.belongings.map((b) => BELONGING_LABELS[b]), order.otherBelongings].filter(Boolean).join(', ')
  const details = [
    ['Cliente', order.customerName],
    ['Kilometraje', formatMileage(order.mileage)],
    ['Motor', vehicle.engine],
    ['Color', vehicle.color],
    ['VIN', vehicle.vin],
    ['Golpes y daños', order.damageNotes],
    ['Objetos', belongings],
  ].filter(([, value]) => value)

  // Al diagnosticar manda el diagnóstico; ya autorizada, lo que hay que hacer.
  const inWork = ['approved', 'in_progress', 'finished'].includes(order.status)
  const diagnosisCard = (
      <Card>
        <CardContent>
          <DiagnosisForm
            diagnosis={order.diagnosis}
            editable={editable}
            onSave={setDiagnosis.mutateAsync}
            onDirtyChange={setUnsaved}
          />
        </CardContent>
      </Card>
  )
  const itemsCard = (
      <Card>
        <CardContent className="grid gap-4">
          <h2 className="font-semibold">Qué se le va a hacer</h2>
          {order.items.length === 0 && order.drafts.length ? null : order.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay piezas ni mano de obra.</p>
          ) : (
            <>
              <Items order={order} title="Refacciones" items={order.items.filter((i) => i.kind === 'part')} />
              <Items order={order} title="Mano de obra" items={order.items.filter((i) => i.kind === 'labor')} />
            </>
          )}
          <RequestedItems order={order} />
        </CardContent>
      </Card>
  )

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <Link to="/work" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Mis órdenes
      </Link>

      <Card>
        <CardContent className="grid gap-4">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-mono">{formatOrderNumber(order.number)}</span>
              <OrderStatusBadge status={order.status} />
            </div>
            <h1 className="text-xl font-semibold">{vehicleLabel(vehicle)}</h1>
            <p className="font-mono">
              {vehicle.plates ?? 'Sin placas'}
              {vehicle.unitNumber ? ` · No. ${vehicle.unitNumber}` : ''}
            </p>
          </div>
          <p className="whitespace-pre-line wrap-anywhere">{order.reason ?? 'Sin motivo anotado.'}</p>
          <WorkTimerBar order={order} />
          <NextStep order={order} unsaved={unsaved} />
        </CardContent>
      </Card>

      {inWork ? itemsCard : null}
      {diagnosisCard}
      <Card>
        <CardContent>
          <InspectionSection order={order} editable={editable} />
        </CardContent>
      </Card>
      {inWork ? null : itemsCard}

      <Card>
        <CardContent>
          <PhotosSection order={order} editable={editable} />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <NotesSection notes={order.notes} editable={editable} onAdd={addNote.mutateAsync} />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <VisitsSection orderId={order.id} />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 whitespace-pre-line wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}

function Items({ order, title, items }: { order: WorkOrderDetail; title: string; items: WorkItem[] }) {
  const setDone = useSetTaskDone(order.id)
  const [rejecting, setRejecting] = useState<WorkItem | null>(null)
  if (items.length === 0) return null
  return (
    <section className="grid gap-2" aria-label={title}>
      <h3 className="text-sm text-muted-foreground">{title}</h3>
      <ul className="grid divide-y rounded-md border">
        {items.map((i) => (
          <li key={i.id} className="flex items-start justify-between gap-4 px-3 py-2.5">
            <span className="grid min-w-0 gap-1">
              {i.kind === 'labor' && order.status === 'in_progress' ? (
                <label className="flex items-start gap-3 max-sm:py-1.5">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0"
                    checked={i.done}
                    disabled={setDone.isPending}
                    onChange={(e) =>
                      setDone.mutate({ itemId: i.id, done: e.target.checked }, { onError: (err) => toast.error(readApiError(err).message) })
                    }
                  />
                  <span className={i.done ? 'text-muted-foreground line-through' : undefined}>{i.description}</span>
                </label>
              ) : (
                <span className="wrap-anywhere">
                  {i.description}
                  {i.done ? <span className="text-sm text-success"> Hecho</span> : null}
                </span>
              )}
              {i.part ? <PartSituationText part={i.part} className="text-sm" /> : null}
              {i.part && isPartReady(i.part.situation) ? (
                <Button variant="outline" size="sm" className="justify-self-start max-sm:h-10" onClick={() => setRejecting(i)}>
                  No le queda
                </Button>
              ) : null}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {formatQuantity(i.quantity)}
              {i.laborMode === 'hourly' ? ' h' : ''}
            </span>
          </li>
        ))}
      </ul>
      {rejecting ? <RejectPartDialog orderId={order.id} item={rejecting} onClose={() => setRejecting(null)} /> : null}
    </section>
  )
}

function NextStep({ order, unsaved }: { order: WorkOrderDetail; unsaved: boolean }) {
  const [open, setOpen] = useState(false)
  const qc = useQueryClient()
  const mutation = useChangeWorkStatus(order.id)
  const change = statusChanges({ status: order.status, statusBeforeCancel: null }, 'mechanic')[0]
  const step = NEXT_STEP[order.status]

  if (!change || !step) {
    const message = WAITING[order.status]
    return message ? <p className="text-sm text-muted-foreground">{message}</p> : null
  }
  const undone = order.items.filter((i) => i.kind === 'labor' && !i.done)
  const missing = order.items.filter((i) => i.part && !isPartReady(i.part.situation))
  const blocked = unsaved
    ? 'Guarda el diagnóstico antes de continuar.'
    : change.to === 'quote' && !order.diagnosis
      ? 'Escribe y guarda el diagnóstico o la revisión para mandarla a cotizar.'
      : change.to === 'finished' && order.timer.stale
        ? 'El tiempo se quedó corriendo desde otro día: pausa el trabajo e indica a qué hora paraste.'
      : change.to === 'finished' && order.pendingDrafts
        ? 'Falta que el mostrador confirme lo que se le va a poner.'
      : change.to === 'finished' && missing.length
        ? `Para terminar falta que llegue: ${missing.map((i) => i.description).join(', ')}.`
        : null

  async function confirm() {
    try {
      const updated = await mutation.mutateAsync({ from: order.status, to: change!.to, reason: null })
      toast.success(`${formatOrderNumber(updated.number)}: ${ORDER_STATUS_LABELS[updated.status]}`)
    } catch (err) {
      toast.error(readApiError(err).message)
      // El mostrador pudo moverla o reasignarla: se muestra su estado real.
      void qc.invalidateQueries({ queryKey: workKeys.detail(order.id) })
    }
    setOpen(false)
  }

  return (
    <div className="grid gap-2">
      <Button size="lg" className="h-12 w-full text-base sm:w-auto sm:justify-self-start" disabled={!!blocked} onClick={() => setOpen(true)}>
        {step.action}
      </Button>
      {blocked ? <p className="text-sm text-muted-foreground">{blocked}</p> : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{step.action}</DialogTitle>
            <DialogDescription>{step.confirm}</DialogDescription>
          </DialogHeader>
          {change.to === 'finished' && undone.length ? (
            <div className="rounded-md border border-warning/40 p-3 text-sm">
              <p className="font-medium text-warning">No has marcado como hecho:</p>
              <ul>
                {undone.map((i) => (
                  <li key={i.id}>{i.description}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" className="max-sm:h-11" onClick={() => setOpen(false)}>
              Volver
            </Button>
            <Button className="max-sm:h-11" disabled={mutation.isPending} onClick={() => void confirm()}>
              {mutation.isPending ? 'Guardando…' : 'Confirmar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

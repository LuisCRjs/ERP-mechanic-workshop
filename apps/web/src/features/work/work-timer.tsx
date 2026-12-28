import { zodResolver } from '@hookform/resolvers/zod'
import { PAUSE_REASONS, type PauseWorkInput, pauseWorkSchema, WORK_STOP_LABELS, type WorkOrderDetail } from '@erp/shared'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/features/orders/format'
import { showServerErrors } from '@/features/orders/server-errors'
import { TimerText } from '@/features/orders/work-tracking'
import { readApiError } from '@/lib/api'
import { usePauseWork, useResumeWork } from './api'

/** Tiempo de la orden en proceso, con pausar y reanudar. */
export function WorkTimerBar({ order }: { order: WorkOrderDetail }) {
  const [pausing, setPausing] = useState(false)
  const resume = useResumeWork(order.id)
  const { timer } = order
  if (order.status !== 'in_progress') {
    return timer.stop ? (
      <p className="text-sm">
        <TimerText timer={timer} />
      </p>
    ) : null
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
      <p className="min-w-0 flex-1 basis-40">
        <TimerText timer={timer} />
      </p>
      {timer.runningSince ? (
        <Button variant="outline" className="max-sm:h-11" onClick={() => setPausing(true)}>
          Pausar
        </Button>
      ) : (
        <Button
          className="max-sm:h-11"
          disabled={resume.isPending}
          onClick={() => resume.mutate(undefined, { onError: (err) => toast.error(readApiError(err).message) })}
        >
          {timer.stop ? 'Reanudar' : 'Empezar a contar'}
        </Button>
      )}
      {pausing ? <PauseDialog order={order} onClose={() => setPausing(false)} /> : null}
    </div>
  )
}

function PauseDialog({ order, onClose }: { order: WorkOrderDetail; onClose: () => void }) {
  const pause = usePauseWork(order.id)
  const { stale, runningSince } = order.timer
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof pauseWorkSchema>, unknown, PauseWorkInput>({
    resolver: zodResolver(pauseWorkSchema),
    defaultValues: { reason: stale ? 'end_of_day' : undefined, note: '', stoppedAt: null },
  })
  const onSubmit = handleSubmit(async (data) => {
    if (stale && !data.stoppedAt) {
      setError('stoppedAt', { message: 'Indica a qué hora dejaste de trabajar' })
      return
    }
    try {
      await pause.mutateAsync(data)
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pausar el trabajo</DialogTitle>
          <DialogDescription>Elige por qué vas a parar.</DialogDescription>
        </DialogHeader>
        <form id="pause-work" onSubmit={onSubmit} className="grid gap-4" noValidate>
          {stale && runningSince ? (
            <Field
              id="pause-stoppedAt"
              label={`Se quedó corriendo desde el ${formatDateTime(runningSince)}. ¿A qué hora dejaste de trabajar?`}
              error={errors.stoppedAt?.message}
            >
              <Input
                id="pause-stoppedAt"
                type="datetime-local"
                aria-invalid={!!errors.stoppedAt}
                {...register('stoppedAt', { setValueAs: (v: string | null) => (v ? new Date(v).toISOString() : null) })}
              />
            </Field>
          ) : null}
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-medium">Motivo</legend>
            {PAUSE_REASONS.map((r) => (
              <label key={r} className="flex items-center gap-3 py-2">
                <input type="radio" value={r} className="size-4" {...register('reason')} />
                {WORK_STOP_LABELS[r]}
              </label>
            ))}
            {errors.reason ? (
              <p role="alert" className="text-sm text-destructive">
                {errors.reason.message}
              </p>
            ) : null}
          </fieldset>
          <Field id="pause-note" label={watch('reason') === 'other' ? 'Cuál' : 'Nota (opcional)'} error={errors.note?.message}>
            <Textarea id="pause-note" rows={2} aria-invalid={!!errors.note} {...register('note')} />
          </Field>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" className="max-sm:h-11" onClick={onClose}>
            Seguir trabajando
          </Button>
          <Button type="submit" form="pause-work" className="max-sm:h-11" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Pausar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

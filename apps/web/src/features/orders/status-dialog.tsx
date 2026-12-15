import {
  type ChangeOrderStatusFormValues,
  type ChangeOrderStatusInput,
  changeOrderStatusSchema,
  formatOrderNumber,
  ORDER_STATUS_LABELS,
  type OrderDetail,
  type StatusChange,
  statusChangeLabel,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { readApiError } from '@/lib/api'
import { ordersKeys, useChangeOrderStatus } from './api'
import { showServerErrors } from './server-errors'

const DESCRIPTIONS: Record<StatusChange['kind'], (from: string, to: string) => string> = {
  forward: (from, to) => `La orden pasará de ${from} a ${to}.`,
  back: (from, to) => `La orden regresará de ${from} a ${to}.`,
  cancel: () => 'La orden quedará cerrada: ya no se podrá editar la recepción ni la cotización.',
  reopen: (from, to) => `La orden dejará de estar ${from.toLowerCase()} y volverá a ${to}.`,
}

/** Confirmación del cambio de estado, con motivo (obligatorio al cancelar o reabrir) o nota opcional. */
export function StatusDialog({
  order,
  change,
  onClose,
}: {
  order: OrderDetail
  change: StatusChange | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const mutation = useChangeOrderStatus(order.id)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ChangeOrderStatusFormValues, unknown, ChangeOrderStatusInput>({
    resolver: zodResolver(changeOrderStatusSchema),
  })

  // `from` y `to` no tienen campo en pantalla: van en los valores del formulario.
  useEffect(() => {
    if (change) reset({ from: order.status, to: change.to, reason: '' })
  }, [change, order.status, reset])

  const onSubmit = handleSubmit(async (data) => {
    try {
      const updated = await mutation.mutateAsync(data)
      toast.success(`${formatOrderNumber(updated.number)}: ${ORDER_STATUS_LABELS[updated.status]}`)
      onClose()
    } catch (err) {
      const { status, message } = readApiError(err)
      if (status === 409) {
        // Otra persona la movió o ya no admite el cambio: se muestra su estado real.
        toast.error(message)
        void qc.invalidateQueries({ queryKey: ordersKeys.detail(order.id) })
        void qc.invalidateQueries({ queryKey: ordersKeys.history(order.id) })
        onClose()
        return
      }
      showServerErrors(err, setError)
    }
  })

  const destructive = change?.kind === 'cancel'
  const from = ORDER_STATUS_LABELS[order.status]
  const to = change ? ORDER_STATUS_LABELS[change.to] : ''

  return (
    <Dialog open={!!change} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {change ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {statusChangeLabel(change)} {formatOrderNumber(order.number)}
              </DialogTitle>
              <DialogDescription>{DESCRIPTIONS[change.kind](from, to)}</DialogDescription>
            </DialogHeader>
            <form id="status-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
              <Field
                id="status-reason"
                label={change.reasonRequired ? 'Motivo' : 'Nota (opcional)'}
                error={errors.reason?.message}
              >
                <Textarea
                  id="status-reason"
                  rows={3}
                  autoFocus={change.reasonRequired}
                  aria-invalid={!!errors.reason}
                  placeholder={
                    change.kind === 'cancel'
                      ? 'Ej. El cliente no aceptó la cotización'
                      : change.kind === 'reopen'
                        ? 'Ej. Se marcó por error'
                        : undefined
                  }
                  {...register('reason')}
                />
              </Field>
            </form>
            <DialogFooter>
              <Button variant="outline" type="button" onClick={onClose}>
                Volver
              </Button>
              <Button
                type="submit"
                form="status-form"
                variant={destructive ? 'destructive' : 'default'}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Guardando…' : destructive ? 'Sí, cancelar orden' : 'Confirmar'}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

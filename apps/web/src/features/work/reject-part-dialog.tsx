import { zodResolver } from '@hookform/resolvers/zod'
import { type RejectPartInput, rejectPartSchema, type WorkItem } from '@erp/shared'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { showServerErrors } from '@/features/orders/server-errors'
import { useRejectPart } from './api'

/** El mecánico reporta que la pieza no le queda al vehículo. */
export function RejectPartDialog({ orderId, item, onClose }: { orderId: string; item: WorkItem; onClose: () => void }) {
  const reject = useRejectPart(orderId)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RejectPartInput>({ resolver: zodResolver(rejectPartSchema), defaultValues: { note: '' } })
  const onSubmit = handleSubmit(async ({ note }) => {
    try {
      await reject.mutateAsync({ itemId: item.id, note })
      toast.success('Reportada: el mostrador la va a cambiar')
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>No le queda: {item.description}</DialogTitle>
          <DialogDescription>El mostrador la vuelve a pedir y devuelve esta.</DialogDescription>
        </DialogHeader>
        <form id="reject-part" onSubmit={onSubmit} noValidate>
          <Field id="reject-note" label="Por qué no le queda" error={errors.note?.message}>
            <Textarea id="reject-note" rows={3} autoFocus aria-invalid={!!errors.note} placeholder="Ej. La rosca es más chica" {...register('note')} />
          </Field>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" className="max-sm:h-11" onClick={onClose}>
            Volver
          </Button>
          <Button type="submit" form="reject-part" className="max-sm:h-11" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Reportar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

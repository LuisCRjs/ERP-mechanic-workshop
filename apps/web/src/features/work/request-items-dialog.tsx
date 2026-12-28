import { zodResolver } from '@hookform/resolvers/zod'
import { type ItemDraftsFormValues, type ItemDraftsInput, itemDraftsInputSchema } from '@erp/shared'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DraftItemsFields } from '@/features/orders/draft-items-fields'
import { showServerErrors } from '@/features/orders/server-errors'
import { useAddDrafts } from './api'

/** El mecánico arma una lista genérica de lo que necesita la orden. */
export function RequestItemsDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const add = useAddDrafts(orderId)
  const [text, setText] = useState('')
  const form = useForm<ItemDraftsFormValues, unknown, ItemDraftsInput>({
    resolver: zodResolver(itemDraftsInputSchema),
    defaultValues: { items: [] },
  })
  const count = form.watch('items').length

  const onSubmit = form.handleSubmit(async (data) => {
    if (text.trim()) {
      form.setError('items', { message: `Toca + para agregar “${text.trim()}” o bórralo` })
      return
    }
    try {
      await add.mutateAsync(data)
      toast.success('Pedido enviado al mostrador')
      onClose()
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[95svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pedir piezas o mano de obra</DialogTitle>
          <DialogDescription>Marca lo que necesitas.</DialogDescription>
        </DialogHeader>
        <FormProvider {...form}>
          <form id="request-items" onSubmit={onSubmit} className="grid gap-4" noValidate>
            <DraftItemsFields listLabel="Tu pedido" text={text} setText={setText} />
          </form>
        </FormProvider>
        <DialogFooter>
          <Button type="button" variant="outline" className="max-sm:h-11" onClick={onClose}>
            Volver
          </Button>
          <Button type="submit" form="request-items" className="max-sm:h-11" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Enviando…' : count ? `Pedir (${count})` : 'Pedir'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

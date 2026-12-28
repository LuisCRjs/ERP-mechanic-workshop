import { zodResolver } from '@hookform/resolvers/zod'
import {
  COMMON_DRAFTS,
  ITEM_KIND_LABELS,
  ITEM_KINDS,
  type ItemDraftsFormValues,
  type ItemDraftsInput,
  itemDraftsInputSchema,
  type ItemKind,
} from '@erp/shared'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { showServerErrors } from '@/features/orders/server-errors'
import { cn } from '@/lib/utils'
import { useAddDrafts } from './api'

/** El mecánico arma una lista genérica: toca lo común o lo escribe, y pone cantidades. */
export function RequestItemsDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const add = useAddDrafts(orderId)
  const [kind, setKind] = useState<ItemKind>('part')
  const [text, setText] = useState('')
  const {
    control,
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ItemDraftsFormValues, unknown, ItemDraftsInput>({
    resolver: zodResolver(itemDraftsInputSchema),
    defaultValues: { items: [] },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const indexOf = (description: string) =>
    fields.findIndex((f) => f.kind === kind && f.description.toLowerCase() === description.toLowerCase())

  function addText() {
    const description = text.trim()
    if (!description) return
    if (indexOf(description) < 0) append({ kind, description, quantity: '1' }, { shouldFocus: false })
    clearErrors()
    setText('')
  }

  const onSubmit = handleSubmit(async (data) => {
    if (text.trim()) {
      setError('items', { message: `Toca + para agregar “${text.trim()}” o bórralo` })
      return
    }
    try {
      await add.mutateAsync(data)
      toast.success('Pedido enviado al mostrador')
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })
  const listError = errors.items?.message ?? errors.items?.root?.message

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[95svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pedir piezas o mano de obra</DialogTitle>
          <DialogDescription>Marca lo que necesitas.</DialogDescription>
        </DialogHeader>
        <form id="request-items" onSubmit={onSubmit} className="grid gap-4" noValidate>
          <div role="radiogroup" aria-label="Qué pides" className="grid grid-cols-2 rounded-md border p-0.5">
            {ITEM_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                className="h-10 rounded-sm text-sm aria-checked:bg-primary aria-checked:text-primary-foreground"
                onClick={() => setKind(k)}
              >
                {ITEM_KIND_LABELS[k]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Lo más pedido">
            {COMMON_DRAFTS[kind].map((d) => {
              const at = indexOf(d)
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={at >= 0}
                  className={cn('h-10 rounded-md border px-3 text-sm', at >= 0 && 'border-primary bg-brand-soft font-medium text-brand')}
                  onClick={() => {
                    clearErrors()
                    if (at >= 0) remove(at)
                    else append({ kind, description: d, quantity: '1' }, { shouldFocus: false })
                  }}
                >
                  {d}
                </button>
              )
            })}
          </div>
          <div className="flex gap-2">
            <Input
              aria-label="Otra cosa"
              placeholder={kind === 'part' ? 'Otra pieza, ej. Soporte de motor' : 'Otro trabajo'}
              maxLength={200}
              className="h-11"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                addText()
              }}
            />
            <Button type="button" variant="outline" className="h-11" aria-label="Agregar a la lista" disabled={!text.trim()} onClick={addText}>
              <Plus aria-hidden />
            </Button>
          </div>
          {fields.length ? (
            <ul className="grid divide-y rounded-md border" aria-label="Tu pedido">
              {fields.map((f, i) => (
                <li key={f.id} className="grid gap-1 p-2 pl-3">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 wrap-anywhere">{f.description}</span>
                    <Input
                      aria-label={`Cantidad de ${f.description}`}
                      inputMode="decimal"
                      className="h-10 w-16 text-center"
                      aria-invalid={!!errors.items?.[i]?.quantity}
                      {...register(`items.${i}.quantity`)}
                    />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${f.description}`} onClick={() => remove(i)}>
                      <X aria-hidden />
                    </Button>
                  </div>
                  {errors.items?.[i]?.quantity ? (
                    <p className="text-sm text-destructive">{errors.items[i].quantity.message}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {listError ? (
            <p role="alert" className="text-sm text-destructive">
              {listError}
            </p>
          ) : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" className="max-sm:h-11" onClick={onClose}>
            Volver
          </Button>
          <Button type="submit" form="request-items" className="max-sm:h-11" disabled={isSubmitting}>
            {isSubmitting ? 'Enviando…' : fields.length ? `Pedir (${fields.length})` : 'Pedir'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

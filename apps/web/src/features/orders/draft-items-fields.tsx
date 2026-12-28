import { COMMON_DRAFTS, ITEM_KIND_LABELS, ITEM_KINDS, type ItemDraftsFormValues, type ItemKind } from '@erp/shared'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, useFormContext } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/**
 * Lista genérica de piezas y mano de obra: se toca lo común o se escribe, y se
 * ponen cantidades. La usan el pedido del mecánico y los paquetes de servicio.
 * `text` es lo escrito sin agregar; el formulario avisa si queda algo ahí.
 */
export function DraftItemsFields({ listLabel, text, setText }: { listLabel: string; text: string; setText: (t: string) => void }) {
  const [kind, setKind] = useState<ItemKind>('part')
  const {
    control,
    register,
    clearErrors,
    formState: { errors },
  } = useFormContext<ItemDraftsFormValues>()
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const indexOf = (description: string) =>
    fields.findIndex((f) => f.kind === kind && f.description.toLowerCase() === description.toLowerCase())

  function addText() {
    const description = text.trim()
    if (!description) return
    if (indexOf(description) < 0) append({ kind, description, quantity: '1' }, { shouldFocus: false })
    clearErrors('items')
    setText('')
  }
  const listError = errors.items?.message ?? errors.items?.root?.message

  return (
    <>
      <div role="radiogroup" aria-label="Qué se agrega" className="grid grid-cols-2 rounded-md border p-0.5">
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
                clearErrors('items')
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
        <ul className="grid divide-y rounded-md border" aria-label={listLabel}>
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
              {errors.items?.[i]?.quantity ? <p className="text-sm text-destructive">{errors.items[i].quantity.message}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {listError ? (
        <p role="alert" className="text-sm text-destructive">
          {listError}
        </p>
      ) : null}
    </>
  )
}

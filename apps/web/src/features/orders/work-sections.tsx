import { zodResolver } from '@hookform/resolvers/zod'
import {
  type OrderDiagnosisFormValues,
  type OrderDiagnosisInput,
  orderDiagnosisSchema,
  type OrderNote,
  type OrderNoteInput,
  orderNoteInputSchema,
} from '@erp/shared'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from './format'
import { showServerErrors } from './server-errors'

/*
 * Diagnóstico y avances, iguales en la vista del mecánico y en el detalle de la
 * orden. Cada pantalla pasa cómo se guardan (`/work` o `/orders`).
 */

export function DiagnosisForm({
  diagnosis,
  editable,
  onSave,
  onDirtyChange,
}: {
  diagnosis: string | null
  editable: boolean
  onSave: (diagnosis: string | null) => Promise<unknown>
  /** Avisa si hay texto sin guardar. */
  onDirtyChange?: (dirty: boolean) => void
}) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<OrderDiagnosisFormValues, unknown, OrderDiagnosisInput>({
    resolver: zodResolver(orderDiagnosisSchema),
    // Si la orden se vuelve a cargar, no se pisa lo que se está escribiendo.
    values: { diagnosis: diagnosis ?? '' },
    resetOptions: { keepDirtyValues: true },
  })
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange])

  const onSubmit = handleSubmit(async (data) => {
    try {
      await onSave(data.diagnosis)
      reset({ diagnosis: data.diagnosis ?? '' })
      toast.success('Diagnóstico guardado')
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  if (!editable) {
    return (
      <section className="grid content-start gap-2">
        <h2 className="font-semibold">Diagnóstico o revisión</h2>
        <p className="text-sm whitespace-pre-line wrap-anywhere">{diagnosis ?? 'Sin diagnóstico anotado.'}</p>
      </section>
    )
  }
  return (
    <form onSubmit={onSubmit} className="grid content-start gap-3" noValidate>
      <Field id="diagnosis" label="Diagnóstico o revisión" error={errors.diagnosis?.message}>
        <Textarea
          id="diagnosis"
          rows={5}
          aria-invalid={!!errors.diagnosis}
          placeholder="Qué falla tiene o qué encontraste al revisarlo, y qué piezas necesita"
          {...register('diagnosis')}
        />
      </Field>
      <Button type="submit" className="max-sm:h-11 sm:justify-self-start" disabled={isSubmitting || !isDirty}>
        {isSubmitting ? 'Guardando…' : 'Guardar diagnóstico'}
      </Button>
    </form>
  )
}

export function NotesSection({
  notes,
  editable,
  onAdd,
}: {
  notes: OrderNote[]
  editable: boolean
  onAdd: (text: string) => Promise<unknown>
}) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OrderNoteInput>({ resolver: zodResolver(orderNoteInputSchema), defaultValues: { text: '' } })

  const onSubmit = handleSubmit(async ({ text }) => {
    try {
      await onAdd(text)
      reset({ text: '' })
      toast.success('Avance guardado')
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  return (
    <section className="grid content-start gap-4" aria-label="Avances">
      {editable ? (
        <form onSubmit={onSubmit} className="grid gap-3" noValidate>
          <Field id="note" label="Avances" error={errors.text?.message}>
            <Textarea
              id="note"
              rows={2}
              aria-invalid={!!errors.text}
              placeholder="Ej. Balatas cambiadas, falta purgar los frenos"
              {...register('text')}
            />
          </Field>
          <Button type="submit" variant="outline" className="max-sm:h-11 sm:justify-self-start" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Agregar avance'}
          </Button>
        </form>
      ) : (
        <h2 className="font-semibold">Avances</h2>
      )}
      {notes.length ? (
        <ol className="grid gap-3">
          {notes.map((n) => (
            <li key={n.id} className="border-l-2 pl-3 text-sm">
              <p className="whitespace-pre-line wrap-anywhere">{n.text}</p>
              <p className="text-xs text-muted-foreground">
                {n.author.name}, {formatDateTime(n.createdAt)}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Todavía no hay avances anotados.</p>
      )}
    </section>
  )
}

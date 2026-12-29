import { CircleAlert } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Control, type FieldValues, useFormState } from 'react-hook-form'
import { Button } from '@/components/ui/button'

type InvalidField = { element: HTMLElement; label: string }

const labelOf = (el: HTMLElement) => {
  const text = (el as HTMLInputElement).labels?.[0]?.textContent ?? el.getAttribute('aria-label') ?? ''
  return text.replace(/\s*\(opcional\)\s*$/, '').trim()
}

/** Campos marcados con error, en el orden en que se ven. */
const invalidFields = (form: HTMLElement): InvalidField[] =>
  [...form.querySelectorAll<HTMLElement>('[aria-invalid="true"]')].map((element) => ({ element, label: labelOf(element) }))

/** Lleva el cursor a un campo; si está en una sección cerrada, la abre. */
function focusField(el: HTMLElement) {
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
  el.focus({ preventScroll: true })
  el.scrollIntoView?.({ block: 'center' })
}

/**
 * "Revisa 2 datos: Proveedor y Refacciones". Al fallar el envío lleva el cursor
 * al primero, de arriba hacia abajo. Va dentro del formulario, que debe usar
 * `shouldFocusError: false`: React Hook Form se salta los campos que no registra.
 */
export function ErrorSummary<T extends FieldValues, C, O extends FieldValues>({ control }: { control: Control<T, C, O> }) {
  const { submitCount, errors, isSubmitting } = useFormState({ control })
  const anchor = useRef<HTMLSpanElement>(null)
  const focused = useRef(0)
  const [fields, setFields] = useState<InvalidField[]>([])

  // Sin dependencias: React Hook Form cambia `errors` por dentro al corregir un campo.
  useEffect(() => {
    const form = anchor.current?.closest('form')
    if (!form) return
    const found = submitCount > 0 && Object.keys(errors).length > 0 ? invalidFields(form) : []
    setFields((now) => (now.length === found.length && now.every((f, i) => f.element === found[i]!.element) ? now : found))
    if (!isSubmitting && submitCount > focused.current) {
      focused.current = submitCount
      if (found[0]) focusField(found[0].element)
    }
  })

  return (
    <>
      <span ref={anchor} hidden />
      {fields.length ? (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0 max-sm:mt-2.5" aria-hidden />
          <span>
            {fields.length === 1 ? 'Revisa 1 dato: ' : `Revisa ${fields.length} datos: `}
            {fields.slice(0, 3).map((f, i, shown) => (
              <span key={i}>
                {i === 0 ? null : i === shown.length - 1 && fields.length <= 3 ? ' y ' : ', '}
                <button type="button" className="rounded-sm underline underline-offset-4 max-sm:py-2" onClick={() => focusField(f.element)}>
                  {f.label || 'este dato'}
                </button>
              </span>
            ))}
            {fields.length > 3 ? ` y ${fields.length - 3} más` : null}
          </span>
        </p>
      ) : null}
    </>
  )
}

/**
 * Barra de acciones de un formulario de pantalla completa, fija al fondo. En
 * celular solo lleva la acción principal; lo demás queda al final del formulario.
 */
export function FormActions<T extends FieldValues, C, O extends FieldValues>({
  control,
  submitting,
  submitLabel,
  submitIcon,
  secondary,
  info,
  onCancel,
}: {
  control: Control<T, C, O>
  submitting: boolean
  submitLabel: string
  submitIcon?: ReactNode
  /** Otra forma de guardar (p. ej. como borrador). */
  secondary?: { label: string; onClick: () => void }
  /** Resumen o lo que falta, junto a los botones. */
  info?: ReactNode
  onCancel: () => void
}) {
  return (
    // En celular la barra es solo el segundo bloque; en computadora, el renglón completo.
    <div className="max-sm:contents sm:sticky sm:bottom-0 sm:z-10 sm:-mx-4 sm:mt-auto sm:-mb-8 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:border-t sm:bg-background sm:px-4 sm:py-3 md:-mx-8 md:px-8">
      <div className="flex gap-2 max-sm:flex-col-reverse sm:order-2 sm:ml-auto">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        {secondary ? (
          <Button type="button" variant="outline" disabled={submitting} onClick={secondary.onClick}>
            {secondary.label}
          </Button>
        ) : null}
      </div>
      <div className="max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-4 max-sm:mt-auto max-sm:-mb-8 max-sm:grid max-sm:gap-2 max-sm:border-t max-sm:bg-background max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:contents">
        <div className="grid min-w-0 gap-1 text-sm empty:hidden sm:order-1">
          <ErrorSummary control={control} />
          {info}
        </div>
        <Button type="submit" className="sm:order-3" disabled={submitting}>
          {submitting ? (
            'Guardando…'
          ) : (
            <>
              {submitIcon}
              {submitLabel}
            </>
          )}
        </Button>
      </div>
    </div>
  )
}

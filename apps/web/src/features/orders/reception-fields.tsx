import {
  BELONGING_LABELS,
  BELONGINGS,
  FUEL_LEVEL_LABELS,
  FUEL_LEVELS,
  fuelLevelSchema,
  mileageSchema,
  type OrderReceptionFormValues,
} from '@erp/shared'
import { useEffect, useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { Field } from '@/components/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatMileage } from './format'
import { CollapsibleSection, receptionSummary } from './reception-details'

/** Lo que va siempre a la vista: motivo de la visita y kilometraje. */
export function ReasonAndMileageFields({ lastMileage }: { lastMileage?: number | null }) {
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<OrderReceptionFormValues>()
  const mileage = mileageSchema.safeParse(watch('mileage'))
  const lower = lastMileage != null && mileage.success && mileage.data < lastMileage

  return (
    <div className="grid gap-4">
      <Field id="reason" label="Motivo (opcional)" error={errors.reason?.message}>
        <Textarea
          id="reason"
          rows={3}
          className="text-base"
          placeholder="Servicio de 60,000 km, ruido al frenar, no enciende…"
          aria-invalid={!!errors.reason}
          {...register('reason')}
        />
      </Field>
      <div className="sm:max-w-xs">
        <Field id="mileage" label="Kilometraje" error={errors.mileage?.message}>
          <Input
            id="mileage"
            inputMode="numeric"
            autoComplete="off"
            placeholder={lastMileage != null ? String(lastMileage) : '85,300'}
            aria-invalid={!!errors.mileage}
            {...register('mileage')}
          />
        </Field>
      </div>
      {lower && !errors.mileage ? (
        <p className="text-sm text-amber-700">
          Es menor que el último registrado ({formatMileage(lastMileage)}). Revisa que esté bien.
        </p>
      ) : null}
    </div>
  )
}

/** Detalles de recepción (sección que se contrae): gasolina, inventario y daños. Todo opcional. */
export function ReceptionDetailsFields() {
  const {
    register,
    formState: { errors },
  } = useFormContext<OrderReceptionFormValues>()
  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-2 sm:max-w-md">
        <legend className="mb-2 text-sm font-medium">Gasolina (opcional)</legend>
        <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Gasolina">
          {FUEL_LEVELS.map((f) => (
            <label
              key={f}
              className="flex-1 cursor-pointer rounded-sm px-2 py-1 text-center text-sm hover:bg-muted has-checked:bg-primary has-checked:text-primary-foreground has-checked:hover:bg-primary"
            >
              <input type="radio" value={f} className="sr-only" {...register('fuelLevel')} />
              {FUEL_LEVEL_LABELS[f]}
            </label>
          ))}
        </div>
        {errors.fuelLevel ? <p className="text-sm text-destructive">{errors.fuelLevel.message}</p> : null}
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Objetos en el vehículo</legend>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
          {BELONGINGS.map((b) => (
            <label key={b} className="flex items-center gap-2 text-sm">
              <input type="checkbox" value={b} className="size-4 accent-primary" {...register('belongings')} />
              {BELONGING_LABELS[b]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="otherBelongings" label="Otros objetos (opcional)" error={errors.otherBelongings?.message}>
        <Input
          id="otherBelongings"
          autoComplete="off"
          placeholder="Silla de bebé, lentes…"
          aria-invalid={!!errors.otherBelongings}
          {...register('otherBelongings')}
        />
      </Field>
      <Field id="damageNotes" label="Golpes y daños visibles (opcional)" error={errors.damageNotes?.message}>
        <Textarea
          id="damageNotes"
          rows={3}
          placeholder="Rayón en la puerta trasera izquierda…"
          aria-invalid={!!errors.damageNotes}
          {...register('damageNotes')}
        />
      </Field>
    </div>
  )
}

const DETAIL_FIELDS = ['fuelLevel', 'belongings', 'otherBelongings', 'damageNotes'] as const

/**
 * Sección contraíble con los detalles de recepción. Muestra un resumen de lo
 * capturado y se abre sola si alguno de sus campos tiene error.
 */
export function ReceptionDetailsSection({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const {
    watch,
    formState: { errors, submitCount },
  } = useFormContext<OrderReceptionFormValues>()
  const hasError = DETAIL_FIELDS.some((f) => errors[f])
  useEffect(() => {
    if (hasError) setOpen(true)
  }, [hasError, submitCount])

  const [fuelLevel, belongings, otherBelongings, damageNotes] = watch(DETAIL_FIELDS)
  const summary = receptionSummary({
    fuelLevel: fuelLevelSchema.safeParse(fuelLevel).data ?? null,
    belongings: belongings ?? [],
    otherBelongings: otherBelongings?.trim() || null,
    damageNotes: damageNotes?.trim() || null,
  })

  return (
    <CollapsibleSection title="Gasolina, inventario y daños" summary={summary} open={open} onOpenChange={setOpen}>
      <ReceptionDetailsFields />
    </CollapsibleSection>
  )
}

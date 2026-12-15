import {
  formatMoney,
  ITEM_KIND_LABELS,
  ITEM_KINDS,
  itemAmounts,
  LABOR_MODE_LABELS,
  LABOR_MODES,
  type OrderItem,
  type OrderItemFormValues,
  type OrderItemInput,
  orderItemInputSchema,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { FormProvider, useForm, useFormContext } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { workshopQueryOptions } from '@/features/workshop/api'
import { CatalogPart, CatalogService } from './item-catalog'
import { useSaveOrderItem } from './api'
import { showServerErrors } from './server-errors'

const toFormValues = (i: OrderItem): OrderItemFormValues => ({
  kind: i.kind,
  laborMode: i.laborMode,
  partId: i.partId,
  serviceId: i.serviceId,
  description: i.description,
  quantity: i.quantity,
  unitPrice: i.unitPrice,
  discountPercent: i.discountPercent === '0.00' ? '' : i.discountPercent,
})

const empty = (kind: OrderItemFormValues['kind']): OrderItemFormValues => ({
  kind,
  laborMode: kind === 'labor' ? 'fixed' : null,
  partId: null,
  serviceId: null,
  description: '',
  quantity: '1',
  unitPrice: '',
  discountPercent: '',
})

/** Alta o edición de una partida, dentro de la misma tabla de la cotización. */
export function ItemForm({
  orderId,
  customerId,
  vehicleId,
  item,
  kind = 'part',
  onDone,
}: {
  orderId: string
  /** Cliente de la orden: su lista de precios da el precio de las refacciones. */
  customerId: string
  /** Vehículo de la orden: se sugieren las refacciones que le quedan. */
  vehicleId: string
  /** Si viene, edita esa partida; si no, agrega una nueva del tipo `kind`. */
  item?: OrderItem
  kind?: OrderItemFormValues['kind']
  onDone: () => void
}) {
  const save = useSaveOrderItem(orderId)
  const form = useForm<OrderItemFormValues, unknown, OrderItemInput>({
    resolver: zodResolver(orderItemInputSchema),
    defaultValues: item ? toFormValues(item) : empty(kind),
  })

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      await save.mutateAsync({ itemId: item?.id, data })
      toast.success(item ? 'Partida actualizada' : 'Partida agregada')
      onDone()
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <FormProvider {...form}>
      <form
        onSubmit={onSubmit}
        noValidate
        aria-label={item ? 'Editar partida' : 'Nueva partida'}
        className="grid gap-4 rounded-md border bg-muted/30 p-4"
      >
        <ItemFields customerId={customerId} vehicleId={vehicleId} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AmountPreview />
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onDone}>
              Cancelar
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? 'Guardando…' : item ? 'Guardar partida' : 'Agregar partida'}
            </Button>
          </div>
        </div>
      </form>
    </FormProvider>
  )
}

function ItemFields({ customerId, vehicleId }: { customerId: string; vehicleId: string }) {
  const {
    register,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useFormContext<OrderItemFormValues>()
  const { data: workshop } = useQuery(workshopQueryOptions)
  const kind = watch('kind')
  const laborMode = watch('laborMode')
  const hourly = kind === 'labor' && laborMode === 'hourly'

  function setKind(k: OrderItemFormValues['kind']) {
    setValue('kind', k)
    setValue('partId', null)
    setValue('serviceId', null)
    setValue('laborMode', k === 'labor' ? (getValues('laborMode') ?? 'fixed') : null)
  }

  function setLaborMode(m: NonNullable<OrderItemFormValues['laborMode']>) {
    setValue('laborMode', m, { shouldValidate: !!errors.laborMode })
    // Por horas: se propone la tarifa del taller si todavía no hay precio.
    if (m === 'hourly' && !String(getValues('unitPrice')).trim() && workshop && workshop.laborRate !== '0.00') {
      setValue('unitPrice', workshop.laborRate)
    }
  }

  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <div className="flex flex-wrap gap-3 sm:col-span-6">
        <ChoiceGroup label="Tipo de partida" options={ITEM_KINDS} labels={ITEM_KIND_LABELS} value={kind} onChange={setKind} />
        {kind === 'labor' ? (
          <ChoiceGroup
            label="Cobro de mano de obra"
            options={LABOR_MODES}
            labels={LABOR_MODE_LABELS}
            value={laborMode}
            onChange={setLaborMode}
          />
        ) : null}
        {errors.laborMode ? <p className="text-sm text-destructive">{errors.laborMode.message}</p> : null}
      </div>
      <div className="sm:col-span-6">
        {kind === 'part' ? <CatalogPart customerId={customerId} vehicleId={vehicleId} /> : <CatalogService />}
      </div>
      <div className="sm:col-span-6">
        <Field id="item-description" label="Descripción" error={errors.description?.message}>
          <Input
            id="item-description"
            autoComplete="off"
            placeholder={kind === 'part' ? 'Balatas delanteras cerámicas' : 'Cambio de balatas delanteras'}
            aria-invalid={!!errors.description}
            {...register('description')}
          />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field id="item-quantity" label={hourly ? 'Horas' : 'Cantidad'} error={errors.quantity?.message}>
          <Input id="item-quantity" inputMode="decimal" autoComplete="off" aria-invalid={!!errors.quantity} {...register('quantity')} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field
          id="item-unitPrice"
          label={hourly ? 'Tarifa por hora (sin IVA)' : 'Precio unitario (sin IVA)'}
          error={errors.unitPrice?.message}
        >
          <Input id="item-unitPrice" inputMode="decimal" autoComplete="off" aria-invalid={!!errors.unitPrice} {...register('unitPrice')} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field id="item-discountPercent" label="Descuento % (opcional)" error={errors.discountPercent?.message}>
          <Input
            id="item-discountPercent"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!errors.discountPercent}
            {...register('discountPercent')}
          />
        </Field>
      </div>
    </div>
  )
}

/** Botones de opción excluyente (tipo de partida, modo de cobro). */
function ChoiceGroup<T extends string>({
  label,
  options,
  labels,
  value,
  onChange,
}: {
  label: string
  options: readonly T[]
  labels: Record<T, string>
  value: T | null
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded-md border bg-background p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className="rounded-sm px-3 py-1 text-sm hover:bg-muted aria-checked:bg-primary aria-checked:text-primary-foreground"
        >
          {labels[o]}
        </button>
      ))}
    </div>
  )
}

/** Importe de la partida mientras se escribe. */
function AmountPreview() {
  const { watch } = useFormContext<OrderItemFormValues>()
  const parsed = orderItemInputSchema.safeParse({ ...watch(), description: 'x', laborMode: watch('laborMode') ?? 'fixed' })
  if (!parsed.success) return <span />
  const { amount, netAmount } = itemAmounts(parsed.data)
  return (
    <p className="text-sm text-muted-foreground">
      Importe: <span className="font-medium text-foreground tabular-nums">{formatMoney(netAmount)}</span>
      {amount !== netAmount ? <span className="ml-1 line-through">{formatMoney(amount)}</span> : null}
    </p>
  )
}

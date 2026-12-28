import { type CreateOrderInput, createOrderSchema, formatOrderNumber, type Order, type OrderFormValues } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { useCreateOrder } from './api'
import { FormActions, FormHeader, FormSection } from './form-layout'
import { ReasonAndMileageFields, ReceptionDetailsSection } from './reception-fields'
import { showServerErrors } from './server-errors'
import { useVehicleHistory, VehicleHistoryNotes } from './vehicle-history'
import { type PickedVehicle, VehicleSection } from './vehicle-section'

const defaults = (vehicleId = ''): OrderFormValues => ({
  vehicle: { mode: 'existing', id: vehicleId },
  mileage: '',
  fuelLevel: null,
  reason: '',
  belongings: [],
  otherBelongings: '',
  damageNotes: '',
})

/** Recibir un vehículo: crea la orden (y, si hace falta, el vehículo y su dueño). */
export function OrderNewPage({
  initialVehicle,
  onCreated,
  onCancel,
}: {
  /** Vehículo preseleccionado (al venir de la lista de vehículos o de la ficha del cliente). */
  initialVehicle?: PickedVehicle
  onCreated: (o: Order) => void
  onCancel: () => void
}) {
  const create = useCreateOrder()
  const [selected, setSelected] = useState<PickedVehicle | null>(initialVehicle ?? null)
  const history = useVehicleHistory(selected?.id)
  const form = useForm<OrderFormValues, unknown, CreateOrderInput>({
    resolver: zodResolver(createOrderSchema),
    defaultValues: defaults(initialVehicle?.id),
  })

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const order = await create.mutateAsync(data)
      toast.success(`Orden ${formatOrderNumber(order.number)} creada`)
      onCreated(order)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="grid gap-6">
        <FormHeader title="Recibir vehículo" description="Anota de quién es, qué vehículo trae y qué necesita." />
        <FormSection step={1} title="Vehículo">
          <div className="grid gap-4">
            <VehicleSection selected={selected} onSelect={setSelected} />
            {selected ? <VehicleHistoryNotes {...history} /> : null}
          </div>
        </FormSection>
        <FormSection step={2} title="Motivo y kilometraje">
          <ReasonAndMileageFields lastMileage={selected ? history.lastOrder?.mileage : null} />
        </FormSection>
        <ReceptionDetailsSection />
        <FormActions submitting={form.formState.isSubmitting} submitLabel="Crear orden" onCancel={onCancel} />
      </form>
    </FormProvider>
  )
}

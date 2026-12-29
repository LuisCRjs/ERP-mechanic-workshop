import { type CreateOrderInput, createOrderSchema, formatOrderNumber, type Order, type OrderFormValues } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormActions } from '@/components/form-actions'
import { FormCard, FormHeader, FormPart, formPageClass } from '@/components/form-page'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { useCreateOrder } from './api'
import { ReasonAndMileageFields, ReceptionDetailsSection } from './reception-fields'
import { showServerErrors } from './server-errors'
import { useVehicleHistory, VehicleHistoryNotes } from './vehicle-history'
import { StepTitle } from './vehicle-facts'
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
    shouldFocusError: false,
  })
  const { isDirty, isSubmitting } = form.formState
  const { allowLeaving, leaveDialog } = useUnsavedChanges(isDirty)

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const order = await create.mutateAsync(data)
      toast.success(`Orden ${formatOrderNumber(order.number)} creada`)
      allowLeaving()
      onCreated(order)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className={formPageClass}>
        <FormHeader back={{ to: '/orders', label: 'Órdenes' }} title="Recibir vehículo" />
        <FormCard>
          <VehicleSection selected={selected} onSelect={setSelected} lastMileage={history.lastOrder?.mileage}>
            <VehicleHistoryNotes openOrders={history.openOrders} creating />
          </VehicleSection>
        </FormCard>
        <FormCard>
          <FormPart title={<StepTitle step={2}>Motivo y kilometraje</StepTitle>}>
            <ReasonAndMileageFields lastMileage={selected ? history.lastOrder?.mileage : null} />
          </FormPart>
          <ReceptionDetailsSection />
        </FormCard>
        <FormActions control={form.control} submitting={isSubmitting} submitLabel="Crear orden" onCancel={onCancel} />
        {leaveDialog}
      </form>
    </FormProvider>
  )
}

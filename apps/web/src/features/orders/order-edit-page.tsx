import {
  formatOrderNumber,
  type Order,
  type OrderReceptionFormValues,
  orderReceptionSchema,
  type UpdateOrderInput,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormActions } from '@/components/form-actions'
import { FormCard, FormHeader, FormPart, formPageClass } from '@/components/form-page'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { useUpdateOrder } from './api'
import { ReasonAndMileageFields, ReceptionDetailsSection } from './reception-fields'
import { showServerErrors } from './server-errors'
import { StepTitle, VehicleFacts } from './vehicle-facts'
import { useVehicleHistory, VehicleHistoryNotes } from './vehicle-history'

const toFormValues = (o: Order): OrderReceptionFormValues => ({
  mileage: String(o.mileage),
  fuelLevel: o.fuelLevel,
  reason: o.reason ?? '',
  belongings: o.belongings,
  otherBelongings: o.otherBelongings ?? '',
  damageNotes: o.damageNotes ?? '',
})

/** Corrige los datos de recepción de una orden que todavía no está cerrada. El vehículo no cambia. */
export function OrderEditPage({
  order,
  onSaved,
  onCancel,
}: {
  order: Order
  onSaved: (o: Order) => void
  onCancel: () => void
}) {
  const update = useUpdateOrder()
  const history = useVehicleHistory(order.vehicleId, order)
  const form = useForm<OrderReceptionFormValues, unknown, UpdateOrderInput>({
    resolver: zodResolver(orderReceptionSchema),
    defaultValues: toFormValues(order),
    shouldFocusError: false,
  })
  const { isDirty, isSubmitting } = form.formState
  const { allowLeaving, leaveDialog } = useUnsavedChanges(isDirty)

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const saved = await update.mutateAsync({ id: order.id, data })
      toast.success('Orden actualizada')
      allowLeaving()
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className={formPageClass}>
        <FormHeader
          back={{ to: '/orders', label: 'Órdenes' }}
          title={
            <>
              Editar recepción <span className="font-mono">{formatOrderNumber(order.number)}</span>
            </>
          }
        />
        <FormCard>
          <FormPart title={<StepTitle step={1}>Vehículo</StepTitle>}>
            <VehicleFacts vehicle={order.vehicle} customer={order.customer} lastMileage={history.lastOrder?.mileage} />
            <VehicleHistoryNotes openOrders={history.openOrders} />
          </FormPart>
        </FormCard>
        <FormCard>
          <FormPart title={<StepTitle step={2}>Motivo y kilometraje</StepTitle>}>
            <ReasonAndMileageFields lastMileage={history.lastOrder?.mileage} />
          </FormPart>
          <ReceptionDetailsSection />
        </FormCard>
        <FormActions control={form.control} submitting={isSubmitting} submitLabel="Guardar cambios" onCancel={onCancel} />
        {leaveDialog}
      </form>
    </FormProvider>
  )
}

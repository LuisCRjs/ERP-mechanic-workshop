import {
  formatOrderNumber,
  formatPhone,
  type Order,
  type OrderReceptionFormValues,
  orderReceptionSchema,
  type UpdateOrderInput,
  vehicleLabel,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { Car } from 'lucide-react'
import { FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { useUpdateOrder } from './api'
import { FormActions, FormHeader, FormSection } from './form-layout'
import { ReasonAndMileageFields, ReceptionDetailsSection } from './reception-fields'
import { showServerErrors } from './server-errors'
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
  })

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const saved = await update.mutateAsync({ id: order.id, data })
      toast.success('Orden actualizada')
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="grid gap-6">
        <FormHeader
          title={
            <>
              Editar recepción <span className="font-mono">{formatOrderNumber(order.number)}</span>
            </>
          }
          description="Corrige los datos que se tomaron al recibir el vehículo."
        />
        <FormSection step={1} title="Vehículo">
          <div className="grid gap-4">
            <div className="flex items-center gap-3 rounded-md border bg-muted/40 px-4 py-3">
              <Car className="size-5 text-muted-foreground" aria-hidden />
              <div>
                <div className="font-medium">
                  {vehicleLabel(order.vehicle)}
                  {order.vehicle.plates ? (
                    <span className="ml-2 font-mono text-muted-foreground">{order.vehicle.plates}</span>
                  ) : null}
                </div>
                <div className="text-sm text-muted-foreground">
                  {[order.customer.name, order.customer.phone && formatPhone(order.customer.phone)].filter(Boolean).join(' · ')}
                </div>
              </div>
            </div>
            <VehicleHistoryNotes {...history} />
          </div>
        </FormSection>
        <FormSection step={2} title="Motivo y kilometraje">
          <ReasonAndMileageFields lastMileage={history.lastOrder?.mileage} />
        </FormSection>
        <ReceptionDetailsSection />
        <FormActions submitting={form.formState.isSubmitting} submitLabel="Guardar cambios" onCancel={onCancel} />
      </form>
    </FormProvider>
  )
}

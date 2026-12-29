import { type Vehicle, type VehicleFormValues, type VehicleInput, vehicleInputSchema, vehicleLabel } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { type FieldPath, FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { errorProps, FieldError } from '@/components/field'
import { ErrorSummary } from '@/components/form-actions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useCloseGuard } from '@/components/unsaved-changes'
import { Label } from '@/components/ui/label'
import { CustomerPicker, type PickedCustomer } from '@/features/customers/customer-picker'
import { readApiError } from '@/lib/api'
import { useSaveVehicle } from './api'
import { VehicleFields } from './vehicle-fields'

function toFormValues(v: Vehicle): VehicleFormValues {
  return {
    customerId: v.customerId,
    plates: v.plates ?? '',
    vin: v.vin ?? '',
    unitNumber: v.unitNumber ?? '',
    make: v.make,
    model: v.model,
    year: v.year === null ? '' : String(v.year),
    color: v.color ?? '',
    engine: v.engine ?? '',
    notes: v.notes ?? '',
  }
}

const empty = (customerId = ''): VehicleFormValues => ({
  customerId,
  plates: '',
  vin: '',
  unitNumber: '',
  make: '',
  model: '',
  year: '',
  color: '',
  engine: '',
  notes: '',
})

export function VehicleDialog({
  open,
  onClose,
  vehicle,
  customer,
}: {
  open: boolean
  onClose: () => void
  /** Si viene, el diálogo edita; si no, da de alta. */
  vehicle?: Vehicle
  /** Dueño preseleccionado al dar de alta desde la ficha del cliente. */
  customer?: PickedCustomer
}) {
  const save = useSaveVehicle()
  const editing = !!vehicle
  const initialOwner = vehicle ? vehicle.customer : customer
  const [owner, setOwner] = useState<PickedCustomer | undefined>(initialOwner)
  const [picking, setPicking] = useState(!initialOwner)

  const form = useForm<VehicleFormValues, unknown, VehicleInput>({
    resolver: zodResolver(vehicleInputSchema),
    shouldFocusError: false,
    defaultValues: empty(),
  })
  const {
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = form

  useEffect(() => {
    if (!open) return
    reset(vehicle ? toFormValues(vehicle) : empty(customer?.id))
    const o = vehicle ? vehicle.customer : customer
    setOwner(o)
    setPicking(!o)
  }, [open, vehicle, customer, reset])

  function pick(c: PickedCustomer) {
    setOwner(c)
    setPicking(false)
    setValue('customerId', c.id, { shouldValidate: true, shouldDirty: true })
  }

  const onSubmit = handleSubmit(async (data) => {
    try {
      const saved = await save.mutateAsync({ id: vehicle?.id, data })
      toast.success(editing ? 'Vehículo actualizado' : `${vehicleLabel(saved)} dado de alta`)
      onClose()
    } catch (err) {
      const { message, fields } = readApiError(err)
      if (fields) {
        for (const [field, msgs] of Object.entries(fields)) {
          setError(field as FieldPath<VehicleFormValues>, { message: msgs[0] })
        }
      } else {
        toast.error(message)
      }
    }
  })

  const ownerChanged = editing && owner && owner.id !== vehicle.customerId

  const { requestClose, leaveDialog } = useCloseGuard(isDirty, onClose)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && requestClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar vehículo' : 'Nuevo vehículo'}</DialogTitle>
          <DialogDescription>
            {editing ? vehicleLabel(vehicle) : 'Solo el dueño, la marca y el modelo son obligatorios.'}
          </DialogDescription>
        </DialogHeader>
        <FormProvider {...form}>
        <form id="vehicle-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="customer">Dueño</Label>
            {picking ? (
              <CustomerPicker id="customer" onPick={pick} {...errorProps('customer', errors.customerId)} />
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5">
                <span id="customer" className="font-medium">
                  {owner?.name}
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setPicking(true)}>
                  Cambiar
                </Button>
              </div>
            )}
            {ownerChanged ? (
              <p className="text-sm text-muted-foreground">
                El vehículo pasará a {owner.name}. Las órdenes pasadas conservan a su dueño anterior.
              </p>
            ) : null}
            <FieldError id="customer">{errors.customerId?.message}</FieldError>
          </div>
          <div className="sm:col-span-2">
            <VehicleFields />
          </div>
          <div className="sm:col-span-2">
            <ErrorSummary control={form.control} />
          </div>
        </form>
        </FormProvider>
        <DialogFooter>
          <Button variant="outline" onClick={requestClose} type="button">
            Cancelar
          </Button>
          <Button type="submit" form="vehicle-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : editing ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </DialogFooter>
        {leaveDialog}
      </DialogContent>
    </Dialog>
  )
}

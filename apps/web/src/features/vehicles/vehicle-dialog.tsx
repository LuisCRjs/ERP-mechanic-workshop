import { type Vehicle, type VehicleFormValues, type VehicleInput, vehicleInputSchema, vehicleLabel } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { type FieldPath, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CustomerPicker, type PickedCustomer } from '@/features/customers/customer-picker'
import { readApiError } from '@/lib/api'
import { useSaveVehicle } from './api'

function toFormValues(v: Vehicle): VehicleFormValues {
  return {
    customerId: v.customerId,
    plates: v.plates ?? '',
    vin: v.vin ?? '',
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

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<VehicleFormValues, unknown, VehicleInput>({
    resolver: zodResolver(vehicleInputSchema),
    defaultValues: empty(),
  })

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
    setValue('customerId', c.id, { shouldValidate: true })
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

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar vehículo' : 'Nuevo vehículo'}</DialogTitle>
          <DialogDescription>
            {editing ? vehicleLabel(vehicle) : 'Solo el dueño, la marca y el modelo son obligatorios.'}
          </DialogDescription>
        </DialogHeader>
        <form id="vehicle-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="customer">Dueño</Label>
            {picking ? (
              <CustomerPicker id="customer" onPick={pick} invalid={!!errors.customerId} />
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
            {errors.customerId ? <p className="text-sm text-destructive">{errors.customerId.message}</p> : null}
          </div>
          <Field id="make" label="Marca" error={errors.make?.message}>
            <Input id="make" autoComplete="off" placeholder="Nissan" aria-invalid={!!errors.make} {...register('make')} />
          </Field>
          <Field id="model" label="Modelo" error={errors.model?.message}>
            <Input id="model" autoComplete="off" placeholder="Versa" aria-invalid={!!errors.model} {...register('model')} />
          </Field>
          <Field id="year" label="Año (opcional)" error={errors.year?.message}>
            <Input id="year" inputMode="numeric" autoComplete="off" aria-invalid={!!errors.year} {...register('year')} />
          </Field>
          <Field id="plates" label="Placas (opcional)" error={errors.plates?.message}>
            <Input
              id="plates"
              autoComplete="off"
              className="uppercase"
              aria-invalid={!!errors.plates}
              {...register('plates')}
            />
          </Field>
          <Field id="color" label="Color (opcional)" error={errors.color?.message}>
            <Input id="color" autoComplete="off" aria-invalid={!!errors.color} {...register('color')} />
          </Field>
          <Field id="engine" label="Motor / versión (opcional)" error={errors.engine?.message}>
            <Input
              id="engine"
              autoComplete="off"
              placeholder="1.6L Advance"
              aria-invalid={!!errors.engine}
              {...register('engine')}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field id="vin" label="VIN / número de serie (opcional)" error={errors.vin?.message}>
              <Input
                id="vin"
                autoComplete="off"
                className="font-mono uppercase"
                aria-invalid={!!errors.vin}
                {...register('vin')}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="notes" label="Notas (opcional)" error={errors.notes?.message}>
              <Textarea id="notes" rows={3} aria-invalid={!!errors.notes} {...register('notes')} />
            </Field>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} type="button">
            Cancelar
          </Button>
          <Button type="submit" form="vehicle-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : editing ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

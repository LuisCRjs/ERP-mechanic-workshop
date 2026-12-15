import { type Customer, type CustomerFormValues, type CustomerInput, customerInputSchema } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { readApiError } from '@/lib/api'
import { useSaveCustomer } from './api'

const empty: CustomerFormValues = { name: '', phone: '', email: '', rfc: '', address: '', notes: '' }

function toFormValues(c: Customer): CustomerFormValues {
  return {
    name: c.name,
    phone: c.phone,
    email: c.email ?? '',
    rfc: c.rfc ?? '',
    address: c.address ?? '',
    notes: c.notes ?? '',
  }
}

export function CustomerDialog({
  open,
  onClose,
  customer,
}: {
  open: boolean
  onClose: () => void
  /** Si viene, el diálogo edita; si no, da de alta. */
  customer?: Customer
}) {
  const save = useSaveCustomer()
  const editing = !!customer

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues, unknown, CustomerInput>({
    resolver: zodResolver(customerInputSchema),
    defaultValues: empty,
  })

  useEffect(() => {
    if (open) reset(customer ? toFormValues(customer) : empty)
  }, [open, customer, reset])

  const onSubmit = handleSubmit(async (data) => {
    try {
      const saved = await save.mutateAsync({ id: customer?.id, data })
      toast.success(editing ? 'Cliente actualizado' : `Cliente ${saved.name} dado de alta`)
      onClose()
    } catch (err) {
      const { message, fields } = readApiError(err)
      if (fields) {
        for (const [field, msgs] of Object.entries(fields)) {
          setError(field as FieldPath<CustomerFormValues>, { message: msgs[0] })
        }
      } else {
        toast.error(message)
      }
    }
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar cliente' : 'Nuevo cliente'}</DialogTitle>
          <DialogDescription>
            {editing ? customer.name : 'Solo el nombre y el teléfono son obligatorios.'}
          </DialogDescription>
        </DialogHeader>
        <form id="customer-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <Field id="name" label="Nombre o razón social" error={errors.name?.message}>
              <Input id="name" autoFocus autoComplete="off" aria-invalid={!!errors.name} {...register('name')} />
            </Field>
          </div>
          <Field id="phone" label="Teléfono" error={errors.phone?.message}>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="55 1234 5678"
              aria-invalid={!!errors.phone}
              {...register('phone')}
            />
          </Field>
          <Field id="email" label="Correo (opcional)" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...register('email')} />
          </Field>
          <Field id="rfc" label="RFC (opcional)" error={errors.rfc?.message}>
            <Input id="rfc" autoComplete="off" className="uppercase" aria-invalid={!!errors.rfc} {...register('rfc')} />
          </Field>
          <Field id="address" label="Dirección (opcional)" error={errors.address?.message}>
            <Input id="address" autoComplete="off" aria-invalid={!!errors.address} {...register('address')} />
          </Field>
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
          <Button type="submit" form="customer-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : editing ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

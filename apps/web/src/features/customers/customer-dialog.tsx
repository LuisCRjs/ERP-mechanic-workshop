import { type Customer, type CustomerFormValues, type CustomerInput, customerInputSchema } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { type FieldPath, FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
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
import { readApiError } from '@/lib/api'
import { useSaveCustomer } from './api'
import { CustomerFields } from './customer-fields'

const empty: CustomerFormValues = { name: '', phone: '', email: '', rfc: '', address: '', notes: '', priceListId: null, legalName: '', taxRegime: '', postalCode: '', cfdiUse: '' }

function toFormValues(c: Customer): CustomerFormValues {
  return {
    name: c.name,
    phone: c.phone,
    email: c.email ?? '',
    rfc: c.rfc ?? '',
    address: c.address ?? '',
    notes: c.notes ?? '',
    priceListId: c.priceListId,
    legalName: c.legalName ?? '',
    taxRegime: c.taxRegime ?? '',
    postalCode: c.postalCode ?? '',
    cfdiUse: c.cfdiUse ?? '',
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

  const form = useForm<CustomerFormValues, unknown, CustomerInput>({
    resolver: zodResolver(customerInputSchema),
    shouldFocusError: false,
    defaultValues: empty,
  })
  const {
    handleSubmit,
    reset,
    setError,
    formState: { isDirty, isSubmitting },
  } = form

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

  const { requestClose, leaveDialog } = useCloseGuard(isDirty, onClose)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && requestClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar cliente' : 'Nuevo cliente'}</DialogTitle>
          <DialogDescription>
            {editing ? customer.name : 'Solo el nombre y el teléfono son obligatorios.'}
          </DialogDescription>
        </DialogHeader>
        <FormProvider {...form}>
          <form id="customer-form" onSubmit={onSubmit} noValidate>
            <CustomerFields autoFocus />
            <div className="mt-4 empty:hidden">
              <ErrorSummary control={form.control} />
            </div>
          </form>
        </FormProvider>
        <DialogFooter>
          <Button variant="outline" onClick={requestClose} type="button">
            Cancelar
          </Button>
          <Button type="submit" form="customer-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : editing ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </DialogFooter>
        {leaveDialog}
      </DialogContent>
    </Dialog>
  )
}

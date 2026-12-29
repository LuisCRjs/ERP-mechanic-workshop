import { type Supplier, type SupplierFormValues, type SupplierInput, supplierInputSchema } from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { ErrorSummary } from '@/components/form-actions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useCloseGuard } from '@/components/unsaved-changes'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { showServerErrors } from '@/features/orders/server-errors'
import { useSaveSupplier } from './api'

const empty = (name = ''): SupplierFormValues => ({
  name,
  legalName: '',
  rfc: '',
  phone: '',
  email: '',
  contactName: '',
  creditDays: '0',
  notes: '',
  active: true,
})

const toFormValues = (s: Supplier): SupplierFormValues => ({
  name: s.name,
  legalName: s.legalName ?? '',
  rfc: s.rfc ?? '',
  phone: s.phone ?? '',
  email: s.email ?? '',
  contactName: s.contactName ?? '',
  creditDays: String(s.creditDays),
  notes: s.notes ?? '',
  active: s.active,
})

/** Alta o edición de un proveedor. `defaults` prellena el alta (desde una entrada o el XML de su factura). */
export function SupplierDialog({
  open,
  onClose,
  supplier,
  defaults,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  supplier?: Supplier
  defaults?: Partial<SupplierFormValues>
  onSaved?: (s: Supplier) => void
}) {
  const save = useSaveSupplier()
  const form = useForm<SupplierFormValues, unknown, SupplierInput>({ resolver: zodResolver(supplierInputSchema), shouldFocusError: false, defaultValues: empty() })
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = form

  useEffect(() => {
    if (open) reset(supplier ? toFormValues(supplier) : { ...empty(), ...defaults })
  }, [open, supplier, defaults, reset])

  const onSubmit = handleSubmit(async (data) => {
    try {
      const saved = await save.mutateAsync({ id: supplier?.id, data })
      toast.success(supplier ? 'Proveedor actualizado' : `Proveedor ${saved.name} dado de alta`)
      onSaved?.(saved)
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  const { requestClose, leaveDialog } = useCloseGuard(isDirty, onClose)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && requestClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{supplier ? 'Editar proveedor' : 'Nuevo proveedor'}</DialogTitle>
          <DialogDescription>Si te da días de crédito, anótalos.</DialogDescription>
        </DialogHeader>
        <form
          id="supplier-form"
          // El diálogo puede abrirse dentro de otro formulario (la entrada): en React el submit
          // atraviesa el portal y llegaría al de afuera.
          onSubmit={(e) => {
            e.stopPropagation()
            void onSubmit(e)
          }}
          noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="supplier-name" label="Nombre" error={errors.name?.message}>
              <Input id="supplier-name" autoComplete="off" autoFocus disabled={supplier?.isCounter} {...register('name')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="supplier-legalName" label="Razón social (opcional)" error={errors.legalName?.message}>
              <Input id="supplier-legalName" autoComplete="off" {...register('legalName')} />
            </Field>
          </div>
          <Field id="supplier-rfc" label="RFC (opcional)" error={errors.rfc?.message}>
            <Input id="supplier-rfc" autoComplete="off" className="uppercase" {...register('rfc')} />
          </Field>
          <Field id="supplier-creditDays" label="Días de crédito" error={errors.creditDays?.message}>
            <Input id="supplier-creditDays" inputMode="numeric" autoComplete="off" {...register('creditDays')} />
          </Field>
          <Field id="supplier-contactName" label="Contacto (opcional)" error={errors.contactName?.message}>
            <Input id="supplier-contactName" autoComplete="off" {...register('contactName')} />
          </Field>
          <Field id="supplier-phone" label="Teléfono (opcional)" error={errors.phone?.message}>
            <Input id="supplier-phone" type="tel" autoComplete="off" {...register('phone')} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="supplier-email" label="Correo (opcional)" error={errors.email?.message}>
              <Input id="supplier-email" type="email" autoComplete="off" {...register('email')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="supplier-notes" label="Notas (opcional)" error={errors.notes?.message}>
              <Textarea id="supplier-notes" rows={2} {...register('notes')} />
            </Field>
          </div>
          {supplier && !supplier.isCounter ? (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" {...register('active')} /> En uso (los dados de baja no se eligen en entradas nuevas)
            </label>
          ) : null}
          <div className="sm:col-span-2">
            <ErrorSummary control={form.control} />
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={requestClose}>
            Cancelar
          </Button>
          <Button type="submit" form="supplier-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogFooter>
        {leaveDialog}
      </DialogContent>
    </Dialog>
  )
}

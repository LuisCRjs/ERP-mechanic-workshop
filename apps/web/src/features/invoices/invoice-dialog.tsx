import {
  type Customer,
  formatInvoiceNumber,
  formatMoney,
  formatOrderNumber,
  GENERIC_RFC,
  genericReceiver,
  INVOICE_PAYMENT_METHOD_LABELS,
  INVOICE_PAYMENT_METHODS,
  type InvoiceDraft,
  type InvoiceFormValues,
  type InvoiceInput,
  invoiceInputSchema,
  type OrderDetail,
  type OrderPayments,
  PAYMENT_FORM_LABELS,
  PAYMENT_FORMS,
  satLabel,
  suggestedPaymentForm,
  toHundredths,
  usesFor,
  vehicleLabel,
  type Workshop,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { type FieldPath, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { CfdiUseOptions, TaxRegimeOptions } from '@/components/tax-options'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCloseGuard } from '@/components/unsaved-changes'
import { customerQueryOptions } from '@/features/customers/api'
import { showServerErrors } from '@/features/orders/server-errors'
import { orderPaymentsQueryOptions } from '@/features/payments/api'
import { workshopQueryOptions } from '@/features/workshop/api'
import { SatKeyField } from '@/features/sat/sat-key-field'
import { invoiceDraftQueryOptions, useIssueInvoice } from './api'

/** Lo que ya se sabe del cliente; lo que falte queda vacío para escribirlo. */
export const receiverOf = (c: Customer): InvoiceFormValues['receiver'] => ({
  rfc: c.rfc && c.rfc !== GENERIC_RFC ? c.rfc : '',
  legalName: c.legalName ?? c.name.toUpperCase(),
  taxRegime: (c.taxRegime ?? '') as InvoiceFormValues['receiver']['taxRegime'],
  postalCode: c.postalCode ?? '',
  cfdiUse: c.cfdiUse ?? 'G03',
})

/** Facturar la orden: a quién, cómo paga y las claves del SAT que falten. */
export function InvoiceDialog({ order, open, onClose }: { order: OrderDetail; open: boolean; onClose: () => void }) {
  const customer = useQuery({ ...customerQueryOptions(order.customerId), enabled: open })
  const workshop = useQuery({ ...workshopQueryOptions, enabled: open })
  const payments = useQuery({ ...orderPaymentsQueryOptions(order.id), enabled: open })
  const draft = useQuery({ ...invoiceDraftQueryOptions(order.id), enabled: open })
  const [dirty, setDirty] = useState(false)
  const close = () => {
    setDirty(false)
    onClose()
  }
  const { requestClose, leaveDialog } = useCloseGuard(dirty, close)
  const failed = [customer, workshop, payments, draft].some((q) => q.isError)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && requestClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Facturar {formatOrderNumber(order.number)}</DialogTitle>
          <DialogDescription>
            Total {formatMoney(order.total)}. Los datos van como en la constancia de situación fiscal del cliente.
          </DialogDescription>
        </DialogHeader>
        {customer.data && workshop.data && payments.data && draft.data ? (
          <InvoiceForm
            order={order}
            customer={customer.data}
            workshop={workshop.data}
            payments={payments.data}
            draft={draft.data}
            onDirty={setDirty}
            onCancel={requestClose}
            onDone={close}
          />
        ) : (
          <p className={`text-sm ${failed ? 'text-destructive' : 'text-muted-foreground'}`}>
            {failed ? 'No se pudieron cargar los datos. Cierra e inténtalo de nuevo.' : 'Cargando…'}
          </p>
        )}
        {leaveDialog}
      </DialogContent>
    </Dialog>
  )
}

function InvoiceForm({
  order,
  customer,
  workshop,
  payments,
  draft,
  onDirty,
  onCancel,
  onDone,
}: {
  order: OrderDetail
  customer: Customer
  workshop: Workshop
  payments: OrderPayments
  draft: InvoiceDraft
  onDirty: (dirty: boolean) => void
  onCancel: () => void
  onDone: () => void
}) {
  const issue = useIssueInvoice(order.id)
  const owes = toHundredths(order.balance) > 0
  // Solo se preguntan las que faltan; se fijan al abrir para que no desaparezcan al elegirlas.
  const [missing] = useState(() => draft.items.map((item, index) => ({ item, index })).filter(({ item }) => !item.satProductKey))
  const form = useForm<InvoiceFormValues, unknown, InvoiceInput>({
    resolver: zodResolver(invoiceInputSchema),
    defaultValues: {
      receiver: customer.rfc === GENERIC_RFC ? genericReceiver(customer.name, workshop.postalCode) : receiverOf(customer),
      paymentMethod: owes ? 'PPD' : 'PUE',
      paymentForm: owes ? '99' : ((suggestedPaymentForm(payments.payments) ?? '') as InvoiceFormValues['paymentForm']),
      items: draft.items.map((i) => ({ itemId: i.itemId, satProductKey: i.satProductKey ?? '' })),
      showVehicle: true,
    },
  })
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    watch,
    formState: { errors, isSubmitting },
  } = form
  const receiver = watch('receiver')
  const generic = receiver.rfc === GENERIC_RFC
  const later = watch('paymentMethod') === 'PPD'
  const noPostalCode = generic && !workshop.postalCode

  function setGeneric(on: boolean) {
    setValue('receiver', on ? genericReceiver(customer.name, workshop.postalCode) : receiverOf(customer), { shouldDirty: true })
    clearErrors('receiver')
    onDirty(true)
  }

  const onSubmit = handleSubmit(async (data) => {
    try {
      const invoice = await issue.mutateAsync(data)
      const number = formatInvoiceNumber(invoice.number)
      if (invoice.status === 'valid') toast.success(`${number} lista por ${formatMoney(invoice.total)}`)
      else toast.warning(`No sabemos todavía si ${number} quedó. Toca “Revisar” en un momento.`)
      onDone()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  const input = (name: FieldPath<InvoiceFormValues>) => ({ id: `invoice-${name}`, ...register(name) })

  return (
    <>
      <form id="invoice-form" onSubmit={onSubmit} onChange={() => onDirty(true)} className="grid gap-6" noValidate>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 font-semibold">Receptor</legend>
          <label className="flex items-center gap-2 text-sm sm:col-span-2 touch:min-h-11">
            <input type="checkbox" className="size-4" checked={generic} onChange={(e) => setGeneric(e.target.checked)} />
            RFC genérico ({GENERIC_RFC}): el cliente no dio el suyo
          </label>
          {noPostalCode ? (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              Falta el código postal del taller: escríbelo en Taller, Datos.
            </p>
          ) : null}
          {generic ? null : (
            <Field id="invoice-receiver.rfc" label="RFC" error={errors.receiver?.rfc?.message}>
              <Input autoComplete="off" className="uppercase" {...input('receiver.rfc')} />
            </Field>
          )}
          <div className={generic ? 'sm:col-span-2' : undefined}>
            <Field id="invoice-receiver.legalName" label="Nombre o razón social" error={errors.receiver?.legalName?.message}>
              <Input autoComplete="off" className="uppercase" {...input('receiver.legalName')} />
            </Field>
          </div>
          {generic ? null : (
            <>
              <div className="sm:col-span-2">
                <Field id="invoice-receiver.taxRegime" label="Régimen fiscal" error={errors.receiver?.taxRegime?.message}>
                  <NativeSelect
                    id="invoice-receiver.taxRegime"
                    {...register('receiver.taxRegime', {
                      // Hay regímenes que solo admiten "Sin efectos fiscales".
                      onChange: (e) => {
                        const uses = usesFor(e.target.value || null)
                        if (!uses.includes(receiver.cfdiUse)) setValue('receiver.cfdiUse', uses[0]!)
                      },
                    })}
                  >
                    <option value="">Elige…</option>
                    <TaxRegimeOptions rfc={receiver.rfc} value={receiver.taxRegime} />
                  </NativeSelect>
                </Field>
              </div>
              <Field id="invoice-receiver.postalCode" label="Código postal" error={errors.receiver?.postalCode?.message}>
                <Input inputMode="numeric" autoComplete="off" maxLength={5} {...input('receiver.postalCode')} />
              </Field>
              <Field id="invoice-receiver.cfdiUse" label="Uso de CFDI" error={errors.receiver?.cfdiUse?.message}>
                <NativeSelect {...input('receiver.cfdiUse')}>
                  <CfdiUseOptions regime={receiver.taxRegime} value={receiver.cfdiUse} />
                </NativeSelect>
              </Field>
            </>
          )}
        </fieldset>

        <fieldset className="grid gap-4">
          <legend className="mb-3 font-semibold">Pago</legend>
          <Field id="invoice-paymentMethod" label="Método de pago" error={errors.paymentMethod?.message}>
            <NativeSelect
              id="invoice-paymentMethod"
              {...register('paymentMethod', {
                onChange: (e) => {
                  const form = e.target.value === 'PPD' ? '99' : (suggestedPaymentForm(payments.payments) ?? '')
                  setValue('paymentForm', form as InvoiceFormValues['paymentForm'])
                  clearErrors('paymentForm')
                },
              })}
            >
              {INVOICE_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {satLabel(m, INVOICE_PAYMENT_METHOD_LABELS)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {later ? (
            <Field id="invoice-paymentForm" label="Forma de pago" error={errors.paymentForm?.message}>
              <Input id="invoice-paymentForm" readOnly value={satLabel('99', PAYMENT_FORM_LABELS)} />
            </Field>
          ) : (
            <Field id="invoice-paymentForm" label="Forma de pago" error={errors.paymentForm?.message}>
              <NativeSelect {...input('paymentForm')}>
                <option value="">Elige…</option>
                {PAYMENT_FORMS.filter((f) => f !== '99').map((f) => (
                  <option key={f} value={f}>
                    {satLabel(f, PAYMENT_FORM_LABELS)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          {later ? (
            <p className="text-sm text-muted-foreground">
              Por cada pago que recibas hay que hacer un complemento de pago.
            </p>
          ) : null}
        </fieldset>

        <fieldset>
          <legend className="mb-3 font-semibold">Contenido del PDF</legend>
          <label className="flex items-center gap-2 text-sm touch:min-h-11">
            <input type="checkbox" className="size-4 shrink-0" {...register('showVehicle')} />
            Datos del vehículo ({[vehicleLabel(order.vehicle), order.vehicle.plates].filter(Boolean).join(', ')})
          </label>
        </fieldset>

        {missing.length ? (
          <fieldset className="grid min-w-0 gap-3">
            <legend className="mb-1 font-semibold">Clave de producto o servicio (SAT)</legend>
            <p className="text-sm text-muted-foreground">Elige qué es cada cosa; en las refacciones se guarda para la próxima.</p>
            {missing.map(({ item, index }) => (
              <SatKeyField
                key={item.itemId}
                id={`invoice-key-${index}`}
                label={item.description}
                catalog="part"
                name={item.description}
                value={watch(`items.${index}.satProductKey`)}
                error={errors.items?.[index]?.satProductKey ? 'Elige una de la lista' : undefined}
                onChange={(key) => {
                  setValue(`items.${index}.satProductKey`, key, { shouldDirty: true })
                  if (key) clearErrors(`items.${index}.satProductKey`)
                  onDirty(true)
                }}
              />
            ))}
          </fieldset>
        ) : null}
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Volver
        </Button>
        <Button type="submit" form="invoice-form" disabled={isSubmitting || noPostalCode}>
          {isSubmitting ? 'Facturando…' : `Facturar ${formatMoney(order.total)}`}
        </Button>
      </DialogFooter>
    </>
  )
}

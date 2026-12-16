import {
  fromHundredths,
  formatMoney,
  type Payable,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type SupplierPaymentFormValues,
  type SupplierPaymentInput,
  supplierPaymentInputSchema,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { formatPayableNumber } from '@erp/shared'
import { formatDay } from '@/features/inventory/receipts-page'
import { showServerErrors } from '@/features/orders/server-errors'
import { useCreateSupplierPayment } from './api'

const today = () => new Date().toLocaleDateString('en-CA')

/** Lo que escribe el usuario en "Importe a pagar", repartido de la factura más antigua a la más nueva. */
export function distribute(amount: string, payables: Payable[]) {
  let left = /^\d+(\.\d{1,2})?$/.test(amount) ? toHundredths(amount) : 0
  return payables.map((p) => {
    const n = Math.min(left, toHundredths(p.balance))
    left -= n
    return n ? fromHundredths(n) : ''
  })
}

/**
 * Pago a un proveedor: se escribe el importe total y se reparte solo entre sus
 * facturas (las más antiguas primero); cada abono se puede ajustar.
 */
export function PaymentDialog({
  supplierId,
  supplierName,
  payables,
  open,
  onClose,
}: {
  supplierId: string
  supplierName: string
  payables: Payable[]
  open: boolean
  onClose: () => void
}) {
  const create = useCreateSupplierPayment()
  const form = useForm<SupplierPaymentFormValues, unknown, SupplierPaymentInput>({
    resolver: zodResolver(supplierPaymentInputSchema),
  })
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = form

  useEffect(() => {
    if (open) {
      reset({
        supplierId,
        paidOn: today(),
        method: 'transfer',
        reference: '',
        notes: '',
        allocations: payables.map((p) => ({ kind: p.kind, documentId: p.documentId, amount: '' })),
      })
    }
  }, [open, supplierId, payables, reset])

  const allocations = watch('allocations') ?? []
  const sum = allocations.reduce((s, a) => s + (/^\d+(\.\d{1,2})?$/.test(String(a.amount)) ? toHundredths(String(a.amount)) : 0), 0)
  const balance = payables.reduce((s, p) => s + toHundredths(p.balance), 0)

  const onSubmit = handleSubmit(async (data) => {
    try {
      const saved = await create.mutateAsync(data)
      toast.success(`Pago de ${formatMoney(saved.amount)} a ${supplierName} registrado`)
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pago a {supplierName}</DialogTitle>
          <DialogDescription>Saldo pendiente {formatMoney(fromHundredths(balance))}. Escribe cuánto pagas y se reparte de la factura más antigua a la más nueva.</DialogDescription>
        </DialogHeader>
        <form id="payment-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="payment-total" label="Importe a pagar">
              <Input
                id="payment-total"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                onChange={(e) => {
                  distribute(e.target.value.replace(/[\s$,]/g, ''), payables).forEach((amount, i) => setValue(`allocations.${i}.amount`, amount))
                }}
              />
            </Field>
            <Field id="payment-paidOn" label="Fecha" error={errors.paidOn?.message}>
              <Input id="payment-paidOn" type="date" {...register('paidOn')} />
            </Field>
            <Field id="payment-method" label="Forma de pago" error={errors.method?.message}>
              <NativeSelect id="payment-method" {...register('method')}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field id="payment-reference" label="Referencia (opcional)" error={errors.reference?.message}>
            <Input id="payment-reference" autoComplete="off" placeholder="Folio de transferencia, número de cheque…" {...register('reference')} />
          </Field>

          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 font-normal">Entrada</th>
                <th className="py-1 font-normal">Vence</th>
                <th className="py-1 text-right font-normal">Saldo</th>
                <th className="w-36 py-1 text-right font-normal">Abono</th>
              </tr>
            </thead>
            <tbody>
              {payables.map((p, i) => (
                <tr key={`${p.kind}:${p.documentId}`} className="border-t">
                  <td className="py-1.5">
                    <span className="font-mono">{formatPayableNumber(p.kind, p.documentNumber)}</span>
                    {p.supplierInvoice ? <span className="text-muted-foreground"> · {p.supplierInvoice}</span> : null}
                  </td>
                  <td className={p.overdue ? 'text-destructive' : undefined}>{formatDay(p.dueOn)}</td>
                  <td className="text-right tabular-nums">{formatMoney(p.balance)}</td>
                  <td className="py-1.5 pl-2">
                    <Input
                      aria-label={`Abono a ${formatPayableNumber(p.kind, p.documentNumber)}`}
                      inputMode="decimal"
                      autoComplete="off"
                      className="text-right"
                      aria-invalid={!!errors.allocations?.[i]?.amount}
                      {...register(`allocations.${i}.amount`)}
                    />
                    {errors.allocations?.[i]?.amount ? <p className="text-xs text-destructive">{errors.allocations[i]?.amount?.message}</p> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {errors.allocations?.message || errors.allocations?.root?.message ? (
            <p className="text-sm text-destructive">{errors.allocations.message ?? errors.allocations.root?.message}</p>
          ) : null}
          <p className="text-right text-sm">
            Total del pago <span className="font-semibold tabular-nums">{formatMoney(fromHundredths(sum))}</span>
          </p>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="payment-form" disabled={isSubmitting || sum === 0}>
            {isSubmitting ? 'Guardando…' : 'Registrar pago'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

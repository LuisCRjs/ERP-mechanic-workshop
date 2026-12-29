import {
  cashChange,
  COLLECT_METHODS,
  CUSTOMER_PAYMENT_METHOD_LABELS,
  CUSTOMER_PAYMENT_KIND_LABELS,
  type CustomerPaymentFormValues,
  type CustomerPaymentInput,
  type CustomerPaymentKind,
  customerPaymentInputSchema,
  formatMoney,
  formatOrderNumber,
  fromHundredths,
  isAdvanceStatus,
  type OrderBalance,
  type OrderInvoice,
  type OrderStatus,
  toHundredths,
  usesBankAccount,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { showServerErrors } from '@/features/orders/server-errors'
import { today } from '@/lib/dates'
import { bankAccountsQueryOptions, orderPaymentsQueryOptions, saleNotePdfUrl, useCreateCustomerPayment } from './api'
import { InvoiceChoice } from './invoice-choice'

const isAmount = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.replace(/[\s$,]/g, ''))

/** Importe que se propone: el saldo al cobrar, lo que está a favor al devolver. */
export function suggestedAmount(kind: CustomerPaymentKind, balance: string): string {
  const b = toHundredths(balance)
  if (kind === 'payment') return b > 0 ? fromHundredths(b) : ''
  return b < 0 ? fromHundredths(-b) : ''
}

/**
 * Registrar un cobro (o anticipo) o una devolución de la orden. En efectivo se
 * puede escribir cuánto entregó el cliente para ver el cambio (no se guarda).
 */
export function CollectDialog({
  order,
  summary,
  kind,
  onClose,
  onCollected,
}: {
  order: { id: string; number: number; status: OrderStatus; invoice?: OrderInvoice | null }
  summary: Pick<OrderBalance, 'balance'>
  kind: CustomerPaymentKind | null
  onClose: () => void
  /** Ya se registró: lo que falta por cobrar. */
  onCollected?: (balance: string) => void
}) {
  const create = useCreateCustomerPayment(order.id)
  const [received, setReceived] = useState('')
  const [answer, setAnswer] = useState<boolean | null>(null)
  const [unanswered, setUnanswered] = useState(false)
  const { data: payments } = useQuery({ ...orderPaymentsQueryOptions(order.id), enabled: kind === 'payment' })
  const { data: allAccounts } = useQuery({ ...bankAccountsQueryOptions, enabled: !!kind })
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CustomerPaymentFormValues, unknown, CustomerPaymentInput>({
    resolver: zodResolver(customerPaymentInputSchema),
  })

  useEffect(() => {
    if (kind) {
      setReceived('')
      setAnswer(null)
      setUnanswered(false)
      reset({
        kind,
        paidOn: today(),
        method: 'cash',
        amount: suggestedAmount(kind, summary.balance),
        accountId: null,
        reference: '',
        notes: '',
      })
    }
    // Solo al abrir: si el saldo cambia con el diálogo abierto, no se pisa lo escrito.
  }, [kind, reset])

  const method = watch('method')
  const amount = String(watch('amount') ?? '')
  const refund = kind === 'refund'
  const accounts = usesBankAccount(method) ? (allAccounts ?? []).filter((a) => a.active) : []
  // Ya facturada no se pregunta; si no, se propone lo que ya dijo en esta orden o en la anterior.
  const asks = !refund && !order.invoice
  const wantsInvoice = order.invoice ? true : (answer ?? payments?.wantsInvoice ?? payments?.suggestedInvoice ?? null)
  const advance = !refund && isAdvanceStatus(order.status)
  const balance = toHundredths(summary.balance)
  const overpaid = advance && isAmount(amount) && toHundredths(amount.replace(/[\s$,]/g, '')) > Math.max(balance, 0)
  const change = method === 'cash' && !refund ? cashChange(received, amount) : null
  // En efectivo, si el cliente entregó menos que el importe, no se registra el importe completo.
  const short = change !== null && toHundredths(change) < 0
  // Lo recibido solo calcula el cambio, pero si se escribió algo que no es un importe (-200, letras) no se cobra a ciegas.
  const badReceived = method === 'cash' && !refund && received.trim() !== '' && !isAmount(received)
  const blocked = short || badReceived
  const receivedClean = received.replace(/[\s$,]/g, '')
  const amountCents = isAmount(amount) ? toHundredths(amount.replace(/[\s$,]/g, '')) : null
  const remaining = !refund && amountCents !== null && balance > 0 && amountCents < balance ? fromHundredths(balance - amountCents) : null

  const onSubmit = handleSubmit(async (data) => {
    if (blocked) return
    if (asks && wantsInvoice === null) return setUnanswered(true)
    try {
      const { summary: after, noteNumber } = await create.mutateAsync({ ...data, wantsInvoice: refund ? null : wantsInvoice })
      const left = toHundredths(after.balance)
      toast.success(
        `${CUSTOMER_PAYMENT_KIND_LABELS[data.kind]} de ${formatMoney(data.amount)} registrado${refund ? 'a' : ''}` +
          (left > 0 ? `. Falta cobrar ${formatMoney(after.balance)}` : left === 0 ? '. La orden quedó pagada' : ''),
        asks && !wantsInvoice && noteNumber
          ? { action: { label: 'Ver nota de venta', onClick: () => window.open(saleNotePdfUrl(order.id), '_blank', 'noopener') } }
          : undefined,
      )
      onCollected?.(after.balance)
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  return (
    <Dialog open={!!kind} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {refund ? 'Devolución' : advance ? 'Anticipo o cobro' : 'Cobro'} · {formatOrderNumber(order.number)}
          </DialogTitle>
          <DialogDescription>
            {refund
              ? `A favor del cliente: ${formatMoney(fromHundredths(-balance))}. Registra el dinero que se le regresa.`
              : balance > 0
                ? `Falta cobrar ${formatMoney(summary.balance)}.`
                : 'Lo que cobres queda como anticipo.'}
          </DialogDescription>
        </DialogHeader>
        <form id="collect-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="collect-amount" label={refund ? 'Importe a devolver' : 'Importe a cobrar'} error={errors.amount?.message}>
              <Input
                id="collect-amount"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                aria-invalid={!!errors.amount}
                className="text-right text-lg"
                {...register('amount')}
              />
            </Field>
            <Field id="collect-method" label={refund ? 'Se devuelve en' : 'Forma de pago'} error={errors.method?.message}>
              <NativeSelect id="collect-method" className="h-10" {...register('method')}>
                {COLLECT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {CUSTOMER_PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>

          {accounts.length ? (
            <Field id="collect-account" label={refund ? '¿De qué cuenta sale?' : '¿A qué cuenta cayó?'} error={errors.accountId?.message}>
              <NativeSelect id="collect-account" {...register('accountId', { setValueAs: (v: string) => v || null })}>
                <option value="">Elige la cuenta</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}

          {asks ? (
            <InvoiceChoice
              id="collect-wants-invoice"
              value={wantsInvoice}
              error={errors.wantsInvoice?.message ?? (unanswered && wantsInvoice === null ? 'Elige si quiere factura' : undefined)}
              onChange={setAnswer}
            />
          ) : null}

          {remaining ? (
            <p className="text-sm text-muted-foreground">
              Van a quedar a deber <span className="font-medium text-foreground">{formatMoney(remaining)}</span>.
            </p>
          ) : null}

          {overpaid ? (
            <p className="text-sm text-muted-foreground">
              Es más de lo que debe ahora. Lo que sobre queda a su favor para lo que falte cotizar, o se le devuelve.
            </p>
          ) : null}

          {method === 'cash' && !refund ? (
            <div className="grid items-end gap-4 rounded-md bg-muted/50 p-3 sm:grid-cols-2">
              <Field id="collect-received" label="Recibido (para calcular el cambio)">
                <Input
                  id="collect-received"
                  inputMode="decimal"
                  autoComplete="off"
                  className="bg-background text-right"
                  aria-invalid={badReceived}
                  aria-describedby={badReceived ? 'collect-received-error' : undefined}
                  value={received}
                  onChange={(e) => setReceived(e.target.value)}
                />
              </Field>
              <p aria-live="polite" className="pb-2 text-right">
                {change !== null && !short ? (
                  <>
                    Cambio <span className="text-lg font-semibold tabular-nums">{formatMoney(change)}</span>
                  </>
                ) : null}
              </p>
            </div>
          ) : null}

          {badReceived ? (
            <p id="collect-received-error" role="alert" className="text-sm text-destructive">
              Lo recibido no es un importe válido: escribe cuánto entregó el cliente (sin signo menos) o déjalo vacío.
            </p>
          ) : null}

          {short ? (
            <div role="alert" className="grid gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="text-destructive">
                El cliente entregó {formatMoney(fromHundredths(toHundredths(receivedClean)))}, menos que el importe a cobrar ({formatMoney(fromHundredths(amountCents ?? 0))}). Corrige el importe o lo recibido.
              </p>
              {toHundredths(receivedClean) > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-self-start"
                  onClick={() => setValue('amount', fromHundredths(toHundredths(receivedClean)), { shouldValidate: true })}
                >
                  Cobrar solo {formatMoney(fromHundredths(toHundredths(receivedClean)))}
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="collect-paidOn" label="Fecha" error={errors.paidOn?.message}>
              <Input id="collect-paidOn" type="date" max={today()} {...register('paidOn')} />
            </Field>
            <Field id="collect-reference" label="Referencia (opcional)" error={errors.reference?.message}>
              <Input
                id="collect-reference"
                autoComplete="off"
                placeholder={method === 'credit_card' || method === 'debit_card' ? 'Últimos 4 dígitos, autorización…' : 'Folio de transferencia, cheque…'}
                {...register('reference')}
              />
            </Field>
          </div>
          <Field id="collect-notes" label="Nota (opcional)" error={errors.notes?.message}>
            <Textarea id="collect-notes" rows={2} {...register('notes')} />
          </Field>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="collect-form" disabled={isSubmitting || blocked}>
            {isSubmitting ? 'Guardando…' : refund ? 'Registrar devolución' : 'Registrar cobro'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

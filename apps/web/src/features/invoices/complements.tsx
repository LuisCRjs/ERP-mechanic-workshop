import {
  complementDueOn,
  CUSTOMER_PAYMENT_METHOD_LABELS,
  type CustomerPayment,
  formatComplementNumber,
  formatInvoiceNumber,
  formatMoney,
  type Invoice,
  type NextComplement,
  nextComplement,
  PAYMENT_FORM_LABELS,
  type PaymentComplement,
  type PaymentForm,
  SAT_FORM_OF_METHOD,
  satLabel,
} from '@erp/shared'
import { Ban, Download, FileText, Mail, ReceiptText, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatDay } from '@/features/inventory/receipts-page'
import { readApiError } from '@/lib/api'
import { complementPdfUrl, complementXmlUrl, useCancelComplement, useIssueComplement, useRefreshComplement } from './api'
import { CancelStampedDialog } from './cancel-dialog'
import { EmailDocumentDialog } from './email-dialog'
import { InvoiceStatusText } from './invoice-status'

type Missing = { payment: CustomerPayment; next: NextComplement }

/** Los pagos de una factura "paga después": los que ya tienen complemento y a los que les falta. */
export function InvoiceComplements({
  invoice,
  payments,
  complements,
  canCancel,
}: {
  invoice: Invoice
  payments: CustomerPayment[]
  complements: PaymentComplement[]
  canCancel: boolean
}) {
  const [issuing, setIssuing] = useState<Missing | null>(null)
  const [cancelling, setCancelling] = useState<PaymentComplement | null>(null)
  const cancel = useCancelComplement()
  const own = complements.filter((c) => c.invoiceId === invoice.id)
  // Del pago más viejo al más nuevo: en ese orden se le descuentan a la factura.
  const missing = [...payments].reverse().flatMap((payment): Missing[] => {
    const next = nextComplement(payment, [invoice], complements)
    return next ? [{ payment, next }] : []
  })
  if (invoice.paymentMethod !== 'PPD' || (invoice.status !== 'valid' && !own.length)) return null

  return (
    <div className="grid gap-2 border-t pt-3">
      <h4 className="text-sm font-semibold">Complementos de pago</h4>
      {!own.length && !missing.length ? <p className="text-sm text-muted-foreground">Se hace uno cada vez que el cliente pague.</p> : null}
      <ul className="grid gap-3 empty:hidden" aria-label={`Complementos de ${formatInvoiceNumber(invoice.number)}`}>
        {missing.map(({ payment, next }) => (
          <li key={payment.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="min-w-0 text-sm">
              <p>
                <span className="font-medium tabular-nums">{formatMoney(next.amount)}</span> · {CUSTOMER_PAYMENT_METHOD_LABELS[payment.method]}, {formatDay(payment.paidOn)}
              </p>
              <p className="text-warning">Falta su complemento: hazlo a más tardar el {formatDay(complementDueOn(payment.paidOn))}</p>
            </div>
            <Button onClick={() => setIssuing({ payment, next })}>
              <ReceiptText aria-hidden /> Hacer complemento
            </Button>
          </li>
        ))}
        {own.map((c) => (
          <ComplementRow key={c.id} complement={c} customerId={invoice.customerId} onCancel={canCancel ? () => setCancelling(c) : undefined} />
        ))}
      </ul>
      <IssueComplementDialog invoice={invoice} missing={issuing} onClose={() => setIssuing(null)} />
      <CancelStampedDialog
        kind="complement"
        folio={cancelling && formatComplementNumber(cancelling.number)}
        onCancel={(motive) => cancel.mutateAsync({ id: cancelling!.id, motive })}
        onClose={() => setCancelling(null)}
      />
    </div>
  )
}

function ComplementRow({ complement: c, customerId, onCancel }: { complement: PaymentComplement; customerId: string; onCancel?: () => void }) {
  const [emailing, setEmailing] = useState(false)
  const refresh = useRefreshComplement()
  const folio = formatComplementNumber(c.number)
  const waiting = c.status === 'pending' || c.status === 'cancel_pending'
  const remaining = Number(c.previousBalance) - Number(c.amount)

  async function check() {
    try {
      const now = await refresh.mutateAsync(c.id)
      if (now.status === c.status) toast.info('Sigue igual: revisa en unos minutos')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div className="min-w-0 text-sm">
        <p className="flex flex-wrap items-center gap-x-3">
          <span className="font-mono font-medium">{folio}</span>
          <InvoiceStatusText invoice={c} kind="complement" />
        </p>
        <p className={c.status === 'cancelled' ? 'text-muted-foreground line-through' : undefined}>
          <span className="tabular-nums">{formatMoney(c.amount)}</span> del {formatDay(c.paidOn)}
          {c.status === 'valid' ? (
            <span className="text-muted-foreground">{remaining > 0 ? `, faltan ${formatMoney(remaining.toFixed(2))}` : ', factura pagada'}</span>
          ) : null}
        </p>
        {c.status === 'failed' && c.error ? <p className="text-destructive wrap-anywhere">{c.error}</p> : null}
      </div>
      <div className="flex flex-wrap gap-1">
        {c.uuid ? (
          <>
            <Button variant="ghost" size="icon" asChild>
              <a href={complementPdfUrl(c.id)} target="_blank" rel="noreferrer" aria-label={`Ver PDF de ${folio}`}>
                <FileText aria-hidden />
              </a>
            </Button>
            <Button variant="ghost" size="icon" asChild>
              <a href={complementXmlUrl(c.id)} download aria-label={`Descargar XML de ${folio}`}>
                <Download aria-hidden />
              </a>
            </Button>
          </>
        ) : null}
        {c.status === 'valid' ? (
          <Button variant="ghost" size="icon" aria-label={`Enviar ${folio} por correo`} onClick={() => setEmailing(true)}>
            <Mail aria-hidden />
          </Button>
        ) : null}
        {waiting ? (
          <Button variant="outline" onClick={check} disabled={refresh.isPending}>
            <RefreshCw aria-hidden /> {refresh.isPending ? 'Revisando…' : 'Revisar'}
          </Button>
        ) : null}
        {c.status === 'valid' && onCancel ? (
          <Button variant="ghost" size="icon" className="text-destructive" aria-label={`Cancelar ${folio}`} onClick={onCancel}>
            <Ban aria-hidden />
          </Button>
        ) : null}
      </div>
      <EmailDocumentDialog kind="complement" id={c.id} folio={folio} customerId={customerId} test={c.test} open={emailing} onClose={() => setEmailing(false)} />
    </li>
  )
}

function IssueComplementDialog({ invoice, missing, onClose }: { invoice: Invoice; missing: Missing | null; onClose: () => void }) {
  const issue = useIssueComplement()
  const [form, setForm] = useState<PaymentForm | ''>('')
  const [error, setError] = useState<string | null>(null)
  const known = missing ? SAT_FORM_OF_METHOD[missing.payment.method] : null

  function close() {
    setForm('')
    setError(null)
    onClose()
  }

  async function submit() {
    if (!missing) return
    if (!known && !form) return setError('Elige la forma de pago')
    try {
      const done = await issue.mutateAsync({ paymentId: missing.payment.id, paymentForm: known ? null : form || null })
      if (done.status === 'valid') toast.success(`Complemento ${formatComplementNumber(done.number)} hecho`)
      else toast.info('Quedó en proceso: revisa en unos minutos')
      close()
    } catch (err) {
      setError(readApiError(err).message)
    }
  }

  return (
    <Dialog open={!!missing} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Complemento de pago</DialogTitle>
          <DialogDescription>Le avisa al SAT que te pagaron parte o toda la factura.</DialogDescription>
        </DialogHeader>
        {missing ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm [&_dd]:text-right [&_dt]:text-muted-foreground">
            <dt>Factura</dt>
            <dd className="font-mono">{formatInvoiceNumber(invoice.number)}</dd>
            <dt>Receptor</dt>
            <dd className="wrap-anywhere">{invoice.receiver.legalName}</dd>
            <dt>Fecha de pago</dt>
            <dd>{formatDay(missing.payment.paidOn)}</dd>
            {known ? (
              <>
                <dt>Forma de pago</dt>
                <dd>{satLabel(known, PAYMENT_FORM_LABELS)}</dd>
              </>
            ) : null}
            <dt>Saldo anterior</dt>
            <dd className="tabular-nums">{formatMoney(missing.next.previousBalance)}</dd>
            <dt>Importe pagado</dt>
            <dd className="font-semibold tabular-nums">{formatMoney(missing.next.amount)}</dd>
            <dt>Saldo insoluto</dt>
            <dd className="tabular-nums">{formatMoney(missing.next.remaining)}</dd>
          </dl>
        ) : null}
        {missing && !known ? (
          <Field id="complement-form" label="Forma de pago">
            <NativeSelect
              id="complement-form"
              value={form}
              onChange={(e) => {
                setForm(e.target.value as PaymentForm)
                setError(null)
              }}
            >
              <option value="">Elige…</option>
              {(['04', '28'] as const).map((f) => (
                <option key={f} value={f}>
                  {satLabel(f, PAYMENT_FORM_LABELS)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            Volver
          </Button>
          <Button type="button" disabled={issue.isPending} onClick={submit}>
            {issue.isPending ? 'Haciendo…' : 'Hacer complemento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

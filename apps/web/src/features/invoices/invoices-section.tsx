import {
  can,
  formatInvoiceNumber,
  formatMoney,
  type Invoice,
  invoiceBlocker,
  type CustomerPayment,
  type OrderDetail,
  type PaymentComplement,
  type SaleGroup,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Ban, Download, FileText, Mail, ReceiptText, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useCurrentUser } from '@/features/auth/session'
import { orderPaymentsQueryOptions, useSetWantsInvoice } from '@/features/payments/api'
import { InvoiceChoice } from '@/features/payments/invoice-choice'
import { formatDateTime } from '@/features/orders/format'
import { readApiError } from '@/lib/api'
import { invoicePdfUrl, invoiceXmlUrl, orderInvoicesQueryOptions, useCancelInvoice, useRefreshInvoice } from './api'
import { CancelStampedDialog } from './cancel-dialog'
import { InvoiceComplements } from './complements'
import { EmailDocumentDialog } from './email-dialog'
import { InvoiceDialog } from './invoice-dialog'
import { InvoiceStatusText } from './invoice-status'

/** Qué va a pasar con la venta, según lo que contestó y cómo pagó. */
const GROUP_TEXT: Partial<Record<SaleGroup, string>> = {
  to_invoice: 'Falta hacer su factura.',
  public: 'Va en la factura a público en general.',
  note: 'Queda con nota de venta.',
  unpaid: 'Se decide cuando termine de pagar.',
}

/** La factura de la orden: hacerla, descargarla y cancelarla. */
export function InvoicesSection({ order }: { order: OrderDetail }) {
  const { role } = useCurrentUser()
  const { data, isPending, isError } = useQuery(orderInvoicesQueryOptions(order.id))
  const [issuing, setIssuing] = useState(false)
  const [cancelling, setCancelling] = useState<Invoice | null>(null)
  const blocker = invoiceBlocker(order)
  const payments = useQuery(orderPaymentsQueryOptions(order.id))
  const cancel = useCancelInvoice()
  const setWants = useSetWantsInvoice(order.id)

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Factura</CardTitle>
        {data?.ready && !blocker ? (
          <Button onClick={() => setIssuing(true)}>
            <ReceiptText aria-hidden /> Facturar
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-4">
        {!order.invoice && order.status !== 'cancelled' && payments.data ? (
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <InvoiceChoice
              id="order-wants-invoice"
              value={setWants.isPending ? setWants.variables : payments.data.wantsInvoice}
              disabled={setWants.isPending}
              onChange={(wants) => setWants.mutate(wants, { onError: (err) => toast.error(readApiError(err).message) })}
            />
            {order.saleGroup && GROUP_TEXT[order.saleGroup] ? <p className="text-sm text-muted-foreground sm:pb-2.5">{GROUP_TEXT[order.saleGroup]}</p> : null}
          </div>
        ) : null}
        {isPending ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : isError ? (
          <p className="text-sm text-destructive">No se pudo cargar la factura.</p>
        ) : (
          <>
            {!data.ready ? (
              <p className="text-sm text-muted-foreground">Todavía no se puede facturar desde aquí: falta conectar Facturapi.</p>
            ) : blocker && !order.invoice ? (
              <p className="text-sm text-muted-foreground">{blocker}.</p>
            ) : null}
            {data.invoices.length ? (
              <ul className="grid gap-3" aria-label="Facturas de la orden">
                {data.invoices.map((i) => (
                  <InvoiceRow
                    key={i.id}
                    invoice={i}
                    payments={payments.data?.payments ?? []}
                    complements={data.complements}
                    onCancel={can(role, 'invoices.cancel') ? () => setCancelling(i) : undefined}
                  />
                ))}
              </ul>
            ) : null}
          </>
        )}
        <InvoiceDialog order={order} open={issuing} onClose={() => setIssuing(false)} />
        <CancelStampedDialog
          kind="invoice"
          folio={cancelling && formatInvoiceNumber(cancelling.number)}
          onCancel={(motive) => cancel.mutateAsync({ id: cancelling!.id, motive })}
          onClose={() => setCancelling(null)}
        />
      </CardContent>
    </Card>
  )
}

function InvoiceRow({
  invoice,
  payments,
  complements,
  onCancel,
}: {
  invoice: Invoice
  payments: CustomerPayment[]
  complements: PaymentComplement[]
  onCancel?: () => void
}) {
  const refresh = useRefreshInvoice()
  const [emailing, setEmailing] = useState(false)
  const waiting = invoice.status === 'pending' || invoice.status === 'cancel_pending'

  async function check() {
    try {
      const now = await refresh.mutateAsync(invoice.id)
      if (now.status === invoice.status) toast.info(waiting && invoice.status === 'pending' ? 'Sigue en proceso: revisa en unos minutos' : 'El cliente todavía no contesta')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <li className="grid gap-3 rounded-md border p-3 sm:px-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3">
            <span className="font-mono font-semibold">{formatInvoiceNumber(invoice.number)}</span>
            <InvoiceStatusText invoice={invoice} />
          </p>
          <p className="text-sm wrap-anywhere">
            {invoice.receiver.legalName} <span className="text-muted-foreground">{invoice.receiver.rfc}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {invoice.createdBy.name}, {formatDateTime(invoice.stampedAt ?? invoice.createdAt)}
          </p>
        </div>
        <p className={`text-lg font-semibold tabular-nums ${invoice.status === 'cancelled' ? 'text-muted-foreground line-through' : ''}`}>
          {formatMoney(invoice.total)}
        </p>
      </div>
      {invoice.status === 'failed' && invoice.error ? <p className="text-sm text-destructive">{invoice.error}</p> : null}
      {invoice.status === 'cancel_pending' ? <p className="text-sm text-muted-foreground">El cliente tiene que aceptar la cancelación.</p> : null}
      {invoice.uuid || waiting ? (
        <div className="flex flex-wrap gap-2">
          {invoice.uuid ? (
            <>
              <Button variant="outline" asChild>
                <a href={invoicePdfUrl(invoice.id)} target="_blank" rel="noreferrer">
                  <FileText aria-hidden /> Ver PDF
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a href={invoiceXmlUrl(invoice.id)} download>
                  <Download aria-hidden /> XML
                </a>
              </Button>
            </>
          ) : null}
          {invoice.status === 'valid' ? (
            <Button variant="outline" onClick={() => setEmailing(true)}>
              <Mail aria-hidden /> Enviar por correo
            </Button>
          ) : null}
          {waiting ? (
            <Button variant="outline" onClick={check} disabled={refresh.isPending}>
              <RefreshCw aria-hidden /> {refresh.isPending ? 'Revisando…' : 'Revisar'}
            </Button>
          ) : null}
          {invoice.status === 'valid' && onCancel ? (
            <Button variant="ghost" className="text-destructive sm:ml-auto" onClick={onCancel}>
              <Ban aria-hidden /> Cancelar factura
            </Button>
          ) : null}
        </div>
      ) : null}
      <EmailDocumentDialog kind="invoice" id={invoice.id} folio={formatInvoiceNumber(invoice.number)} customerId={invoice.customerId} test={invoice.test} open={emailing} onClose={() => setEmailing(false)} />
      <InvoiceComplements invoice={invoice} payments={payments} complements={complements} canCancel={!!onCancel} />
    </li>
  )
}

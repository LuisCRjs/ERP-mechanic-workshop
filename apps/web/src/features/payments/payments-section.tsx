import {
  canHaveSaleNote,
  CUSTOMER_PAYMENT_KIND_LABELS,
  CUSTOMER_PAYMENT_METHOD_LABELS,
  type CustomerPayment,
  type CustomerPaymentKind,
  formatMoney,
  formatSaleNoteNumber,
  fromHundredths,
  nextComplement,
  type OrderDetail,
  toHundredths,
  can,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Ban, FileText, HandCoins, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { DataList, SubLine } from '@/components/data-list'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { orderInvoicesQueryOptions } from '@/features/invoices/api'
import { formatDay } from '@/features/inventory/receipts-page'
import { readApiError } from '@/lib/api'
import { orderPaymentsQueryOptions, saleNotePdfUrl, useCancelCustomerPayment, useCreateSaleNote } from './api'
import { CollectDialog } from './collect-dialog'

/** Cobros de la orden: total, cobrado, lo que debe, la lista y los botones para cobrar o devolver. */
export function PaymentsSection({ order }: { order: OrderDetail }) {
  const me = useCurrentUser()
  const { data, isPending, isError } = useQuery(orderPaymentsQueryOptions(order.id))
  const billing = useQuery({ ...orderInvoicesQueryOptions(order.id), enabled: !!order.invoice }).data
  const [collecting, setCollecting] = useState<CustomerPaymentKind | null>(null)
  const [cancelling, setCancelling] = useState<CustomerPayment | null>(null)
  const canCancel = can(me.role, 'payments.cancel')

  const balance = data ? toHundredths(data.summary.balance) : 0
  const canCharge = order.status !== 'cancelled' && (balance > 0 || !['finished', 'delivered'].includes(order.status))

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Cobros</CardTitle>
        <div className="flex flex-wrap gap-2">
          {data ? <SaleNoteButton order={order} number={data.noteNumber} /> : null}
          {balance < 0 ? (
            <Button variant="outline" onClick={() => setCollecting('refund')}>
              <Undo2 aria-hidden /> Registrar devolución
            </Button>
          ) : null}
          {canCharge ? (
            <Button onClick={() => setCollecting('payment')} disabled={!data}>
              <HandCoins aria-hidden /> {balance > 0 ? 'Cobrar' : 'Registrar anticipo'}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        {isPending ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : isError ? (
          <p className="text-sm text-destructive">No se pudieron cargar los cobros.</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Amount label={order.status === 'cancelled' ? 'Total (cancelada)' : 'Total'} value={data.summary.billed} />
              <Amount label="Cobrado" value={data.summary.paid} />
              {toHundredths(data.summary.refunded) > 0 ? <Amount label="Devuelto" value={data.summary.refunded} /> : null}
              {balance >= 0 ? (
                <Amount label="Debe" value={data.summary.balance} tone={balance > 0 ? 'due' : 'ok'} />
              ) : (
                <Amount label="A favor del cliente" value={fromHundredths(-balance)} tone="due" />
              )}
            </dl>
            {balance < 0 && order.status === 'cancelled' ? (
              <p className="text-sm text-destructive">La orden está cancelada: registra la devolución de lo cobrado.</p>
            ) : null}
            {data.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no se ha cobrado nada.</p>
            ) : (
              <DataList
                plain
                label="Cobros de la orden"
                rows={data.payments}
                rowKey={(p) => p.id}
                empty={null}
                rowClassName={(p) => (p.cancelled ? 'text-muted-foreground' : undefined)}
                columns={[
                  {
                    header: 'Movimiento',
                    slot: 'title',
                    cell: (p) => (
                      <>
                        {CUSTOMER_PAYMENT_KIND_LABELS[p.kind]} · {CUSTOMER_PAYMENT_METHOD_LABELS[p.method]}
                        {p.account ? <SubLine>{p.account.name}</SubLine> : null}
                        {p.reference ? <SubLine>{p.reference}</SubLine> : null}
                        {p.notes ? <SubLine className="whitespace-pre-line">{p.notes}</SubLine> : null}
                        {billing && nextComplement(p, billing.invoices, billing.complements) ? <SubLine className="text-warning">Falta el complemento de pago</SubLine> : null}
                        {p.cancelled ? <SubLine className="text-destructive">Cancelado: {p.cancelReason}</SubLine> : null}
                      </>
                    ),
                  },
                  { header: 'Fecha', slot: 'detail', cell: (p) => <span className="whitespace-nowrap">{formatDay(p.paidOn)}</span> },
                  { header: 'Quién', slot: 'extra', cell: (p) => p.createdBy.name },
                  {
                    header: 'Importe',
                    slot: 'amount',
                    align: 'right',
                    cell: (p) => (
                      <span className={p.cancelled ? 'line-through' : undefined}>
                        {p.kind === 'refund' ? '−' : ''}
                        {formatMoney(p.amount)}
                      </span>
                    ),
                  },
                  canCancel && {
                    header: 'Acciones',
                    hideHeader: true,
                    slot: 'action',
                    cell: (p) =>
                      p.cancelled ? null : (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Cancelar ${CUSTOMER_PAYMENT_KIND_LABELS[p.kind].toLowerCase()} de ${formatMoney(p.amount)}`}
                          onClick={() => setCancelling(p)}
                        >
                          <Ban aria-hidden />
                        </Button>
                      ),
                  },
                ]}
              />
            )}
            <CollectDialog order={order} summary={data.summary} kind={collecting} onClose={() => setCollecting(null)} />
          </>
        )}
        <CancelPaymentDialog orderId={order.id} payment={cancelling} onClose={() => setCancelling(null)} />
      </CardContent>
    </Card>
  )
}

/** La nota de venta: se hace una vez y después solo se abre. */
function SaleNoteButton({ order, number }: { order: OrderDetail; number: number | null }) {
  const create = useCreateSaleNote(order.id)
  if (number !== null) {
    return (
      <Button variant="outline" asChild>
        <a href={saleNotePdfUrl(order.id)} target="_blank" rel="noreferrer">
          <FileText aria-hidden /> Ver nota {formatSaleNoteNumber(number)}
        </a>
      </Button>
    )
  }
  if (!canHaveSaleNote(order) || order.wantsInvoice || order.invoice) return null
  return (
    <Button
      variant="outline"
      disabled={create.isPending}
      onClick={() => create.mutate(undefined, { onError: (err) => toast.error(readApiError(err).message) })}
    >
      <FileText aria-hidden /> Hacer nota de venta
    </Button>
  )
}

function Amount({ label, value, tone }: { label: string; value: string; tone?: 'due' | 'ok' }) {
  const color = tone === 'due' ? 'text-destructive' : tone === 'ok' ? 'text-success' : ''
  return (
    <div className="rounded-md border px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`text-lg font-semibold tabular-nums ${color}`}>{formatMoney(value)}</dd>
    </div>
  )
}

function CancelPaymentDialog({
  orderId,
  payment,
  onClose,
}: {
  orderId: string
  payment: CustomerPayment | null
  onClose: () => void
}) {
  const cancel = useCancelCustomerPayment(orderId)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const label = payment ? CUSTOMER_PAYMENT_KIND_LABELS[payment.kind].toLowerCase() : ''

  function close() {
    setReason('')
    setError(null)
    onClose()
  }

  async function submit() {
    if (!payment) return
    if (!reason.trim()) return setError('Escribe el motivo de la cancelación')
    try {
      await cancel.mutateAsync({ id: payment.id, reason })
      toast.success(payment.kind === 'refund' ? 'Devolución cancelada' : 'Cobro cancelado')
      close()
    } catch (err) {
      setError(readApiError(err).message)
    }
  }

  return (
    <Dialog open={!!payment} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Cancelar {label} de {payment ? formatMoney(payment.amount) : ''}
          </DialogTitle>
          <DialogDescription>
            Ya no se toma en cuenta en lo que debe el cliente. Seguirá en la lista como cancelado.
          </DialogDescription>
        </DialogHeader>
        <label htmlFor="cancel-customer-payment-reason" className="text-sm font-medium">
          Motivo
        </label>
        <Textarea
          id="cancel-customer-payment-reason"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ej. Se capturó dos veces"
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Volver
          </Button>
          <Button variant="destructive" disabled={cancel.isPending} onClick={submit}>
            Sí, cancelar {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

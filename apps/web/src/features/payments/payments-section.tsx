import {
  canCancelCustomerPayments,
  CUSTOMER_PAYMENT_KIND_LABELS,
  type CustomerPayment,
  type CustomerPaymentKind,
  formatMoney,
  fromHundredths,
  type OrderDetail,
  PAYMENT_METHOD_LABELS,
  toHundredths,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Ban, HandCoins, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { formatDay } from '@/features/inventory/receipts-page'
import { readApiError } from '@/lib/api'
import { orderPaymentsQueryOptions, useCancelCustomerPayment } from './api'
import { CollectDialog } from './collect-dialog'

/** Cobros de la orden: total, cobrado, saldo, la lista y los botones para cobrar o devolver. */
export function PaymentsSection({ order }: { order: OrderDetail }) {
  const me = useCurrentUser()
  const { data, isPending, isError } = useQuery(orderPaymentsQueryOptions(order.id))
  const [collecting, setCollecting] = useState<CustomerPaymentKind | null>(null)
  const [cancelling, setCancelling] = useState<CustomerPayment | null>(null)
  const canCancel = canCancelCustomerPayments(me.role)

  const balance = data ? toHundredths(data.summary.balance) : 0
  const canCharge = order.status !== 'cancelled' && (balance > 0 || !['finished', 'delivered'].includes(order.status))

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Cobros</CardTitle>
        <div className="flex gap-2">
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
                <Amount label="Saldo" value={data.summary.balance} tone={balance > 0 ? 'due' : 'ok'} />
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
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Movimiento</TableHead>
                      <TableHead>Registró</TableHead>
                      <TableHead className="text-right">Importe</TableHead>
                      {canCancel ? (
                        <TableHead className="w-12">
                          <span className="sr-only">Acciones</span>
                        </TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.payments.map((p) => (
                      <TableRow key={p.id} className={p.cancelled ? 'text-muted-foreground' : undefined}>
                        <TableCell className="whitespace-nowrap">{formatDay(p.paidOn)}</TableCell>
                        <TableCell>
                          {CUSTOMER_PAYMENT_KIND_LABELS[p.kind]} · {PAYMENT_METHOD_LABELS[p.method]}
                          {p.reference ? <div className="text-xs text-muted-foreground">{p.reference}</div> : null}
                          {p.notes ? <div className="text-xs text-muted-foreground whitespace-pre-line">{p.notes}</div> : null}
                          {p.cancelled ? <div className="text-xs text-destructive">Cancelado: {p.cancelReason}</div> : null}
                        </TableCell>
                        <TableCell>{p.createdBy.name}</TableCell>
                        <TableCell
                          className={`text-right tabular-nums ${p.cancelled ? 'line-through' : 'font-medium'} ${p.kind === 'refund' && !p.cancelled ? 'text-destructive' : ''}`}
                        >
                          {p.kind === 'refund' ? '−' : ''}
                          {formatMoney(p.amount)}
                        </TableCell>
                        {canCancel ? (
                          <TableCell>
                            {!p.cancelled ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Cancelar ${CUSTOMER_PAYMENT_KIND_LABELS[p.kind].toLowerCase()}`}
                                onClick={() => setCancelling(p)}
                              >
                                <Ban aria-hidden />
                              </Button>
                            ) : null}
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <CollectDialog order={order} summary={data.summary} kind={collecting} onClose={() => setCollecting(null)} />
          </>
        )}
        <CancelPaymentDialog orderId={order.id} payment={cancelling} onClose={() => setCancelling(null)} />
      </CardContent>
    </Card>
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

import {
  canCancelSupplierPayments,
  canPaySuppliers,
  formatMoney,
  formatPhone,
  formatPayableNumber,
  PAYMENT_METHOD_LABELS,
  type Supplier,
  type SupplierPayment,
  toHundredths,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Ban, Banknote, Pencil, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { MessageRow } from '@/features/inventory/parts-page'
import { formatDay } from '@/features/inventory/receipts-page'
import { readApiError } from '@/lib/api'
import { creditNotesQueryOptions, payablesQueryOptions, supplierPaymentsQueryOptions, supplierQueryOptions, useCancelSupplierPayment } from './api'
import { CreditNotesTable } from './credit-notes-page'
import { PaymentDialog } from './payment-dialog'
import { PayablesTable } from './payables-table'
import { Stat } from './payables-page'
import { SupplierDialog } from './supplier-dialog'

/** Proveedor: datos, saldo, facturas por pagar, pagos y sus entradas. */
export function SupplierDetailPage({ supplierId }: { supplierId: string }) {
  const me = useCurrentUser()
  const canPay = canPaySuppliers(me.role)
  const { data: supplier } = useQuery(supplierQueryOptions(supplierId))
  const { data: payables = [] } = useQuery({ ...payablesQueryOptions({ supplierId }), enabled: canPay })
  const { data: creditNotes = [] } = useQuery({ ...creditNotesQueryOptions({ supplierId }), enabled: canPay })
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)
  if (!supplier) return <p className="text-muted-foreground">Cargando…</p>

  return (
    <div className="grid gap-6">
      <Link to="/suppliers" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Proveedores
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {supplier.name}
            {!supplier.active ? <span className="ml-2 text-base font-normal text-muted-foreground">(inactivo)</span> : null}
          </h1>
          <p className="text-muted-foreground">
            {[supplier.legalName, supplier.rfc, supplier.creditDays ? `Crédito ${supplier.creditDays} días` : 'Contado'].filter(Boolean).join(' · ')}
          </p>
          <p className="text-sm text-muted-foreground">
            {[supplier.contactName, supplier.phone ? formatPhone(supplier.phone) : null, supplier.email].filter(Boolean).join(' · ')}
          </p>
          {supplier.notes ? <p className="mt-1 text-sm whitespace-pre-line">{supplier.notes}</p> : null}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to="/receipts" search={{ supplierId }}>
              Ver entradas
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Editar
          </Button>
          {canPay ? (
            <Button variant="outline" asChild>
              <Link to="/credit-notes/new" search={{ supplierId }}>
                <Undo2 aria-hidden /> Nota de crédito
              </Link>
            </Button>
          ) : null}
          {canPay && payables.length ? (
            <Button onClick={() => setPaying(true)}>
              <Banknote aria-hidden /> Registrar pago
            </Button>
          ) : null}
        </div>
      </div>

      {canPay ? (
        <>
          <div className="flex flex-wrap gap-4">
            <Stat label="Saldo" value={formatMoney(supplier.balance ?? '0')} />
            <Stat label="Vencido" value={formatMoney(supplier.overdue ?? '0')} danger={toHundredths(supplier.overdue ?? '0') > 0} />
            {toHundredths(supplier.credit ?? '0') > 0 ? <Stat label="A favor (notas de crédito)" value={formatMoney(supplier.credit ?? '0')} /> : null}
          </div>
          <section className="grid gap-2">
            <h2 className="font-medium">Facturas por pagar</h2>
            <PayablesTable payables={payables} empty="No se le debe nada." />
          </section>
          <Payments supplier={supplier} />
          {creditNotes.length ? (
            <section className="grid gap-2">
              <h2 className="font-medium">Notas de crédito</h2>
              <CreditNotesTable notes={creditNotes} empty="Sin notas de crédito." />
            </section>
          ) : null}
          <PaymentDialog
            supplierId={supplier.id}
            supplierName={supplier.name}
            payables={payables}
            open={paying}
            onClose={() => setPaying(false)}
          />
        </>
      ) : null}

      <SupplierDialog open={editing} supplier={supplier} onClose={() => setEditing(false)} />
    </div>
  )
}

function Payments({ supplier }: { supplier: Supplier }) {
  const me = useCurrentUser()
  const { data, isPending } = useQuery(supplierPaymentsQueryOptions(supplier.id))
  const [cancelling, setCancelling] = useState<SupplierPayment | null>(null)
  const canCancel = canCancelSupplierPayments(me.role)
  const columns = canCancel ? 6 : 5
  return (
    <section className="grid gap-2">
      <h2 className="font-medium">Pagos</h2>
      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Forma</TableHead>
              <TableHead>Aplicado a</TableHead>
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
            {isPending ? (
              <MessageRow columns={columns}>Cargando…</MessageRow>
            ) : !data?.length ? (
              <MessageRow columns={columns}>Sin pagos.</MessageRow>
            ) : (
              data.map((p) => (
                <TableRow key={p.id} className={p.cancelled ? 'text-muted-foreground' : undefined}>
                  <TableCell className="whitespace-nowrap">{formatDay(p.paidOn)}</TableCell>
                  <TableCell>
                    {PAYMENT_METHOD_LABELS[p.method]}
                    {p.reference ? <div className="text-xs text-muted-foreground">{p.reference}</div> : null}
                  </TableCell>
                  <TableCell className="text-sm">
                    {p.allocations.map((a) => `${formatPayableNumber(a.kind, a.documentNumber)} ${formatMoney(a.amount)}`).join(', ')}
                    {p.cancelled ? <div className="text-xs text-destructive">Cancelado: {p.cancelReason}</div> : null}
                  </TableCell>
                  <TableCell>{p.createdBy.name}</TableCell>
                  <TableCell className={`text-right tabular-nums ${p.cancelled ? 'line-through' : 'font-medium'}`}>{formatMoney(p.amount)}</TableCell>
                  {canCancel ? (
                    <TableCell>
                      {!p.cancelled ? (
                        <Button variant="ghost" size="icon" aria-label="Cancelar pago" onClick={() => setCancelling(p)}>
                          <Ban aria-hidden />
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <CancelPaymentDialog payment={cancelling} onClose={() => setCancelling(null)} />
    </section>
  )
}

function CancelPaymentDialog({ payment, onClose }: { payment: SupplierPayment | null; onClose: () => void }) {
  const cancel = useCancelSupplierPayment()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit() {
    if (!payment) return
    if (!reason.trim()) return setError('Escribe el motivo de la cancelación')
    try {
      await cancel.mutateAsync({ id: payment.id, reason })
      toast.success('Pago cancelado')
      setReason('')
      setError(null)
      onClose()
    } catch (err) {
      setError(readApiError(err).message)
    }
  }
  return (
    <Dialog open={!!payment} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar pago de {payment ? formatMoney(payment.amount) : ''}</DialogTitle>
          <DialogDescription>Las facturas a las que se abonó vuelven a tener ese saldo. El pago queda en el historial como cancelado.</DialogDescription>
        </DialogHeader>
        <label htmlFor="cancel-payment-reason" className="text-sm font-medium">
          Motivo
        </label>
        <Textarea id="cancel-payment-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. El cheque rebotó" />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Volver
          </Button>
          <Button variant="destructive" disabled={cancel.isPending} onClick={submit}>
            Sí, cancelar pago
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

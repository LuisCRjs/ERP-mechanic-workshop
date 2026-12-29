import { can, formatCost, formatMoney, formatPartQuantity, formatReceiptNumber, type Receipt } from '@erp/shared'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { ArrowLeft, Ban, PackagePlus, Pencil, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { FormCard, FormPart } from '@/components/form-page'
import { useCancelReceipt, useDeleteReceipt } from './api'
import { useExpectedParts } from './expected-parts'
import { StoreReceiptDialog, useStoreReceipt } from './store-receipt'
import { formatDay, ReceiptStatusBadge } from './receipts-page'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })

type Confirm = 'apply' | 'cancel' | 'delete' | null

export function ReceiptDetailPage({ receipt }: { receipt: Receipt }) {
  const me = useCurrentUser()
  const navigate = useNavigate()
  const store = useStoreReceipt()
  // Al capturarla se quiso meter al almacén y no se pudo; y, si traía gastos, su factura.
  const notStored = useRouterState({ select: (s) => s.location.state.receiptNotStored })
  const expenseFromInvoice = useRouterState({ select: (s) => s.location.state.expenseFromInvoice })
  const cancel = useCancelReceipt()
  const remove = useDeleteReceipt()
  const expected = useExpectedParts(receipt.status === 'draft' ? receipt.supplier.id : '').filter((r) =>
    receipt.lines.some((l) => l.part.id === r.part.id),
  )
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [reason, setReason] = useState('')
  const [storing, setStoring] = useState(false)
  const [storeError, setStoreError] = useState(notStored)
  const busy = cancel.isPending || remove.isPending
  const folio = formatReceiptNumber(receipt.number)

  async function run() {
    try {
      if (confirm === 'cancel') {
        if (!reason.trim()) return
        await cancel.mutateAsync({ id: receipt.id, reason: reason.trim() })
        toast.success(`Entrada ${folio} cancelada`)
      } else if (confirm === 'delete') {
        await remove.mutateAsync(receipt.id)
        toast.success(`Borrador ${folio} borrado`)
        await navigate({ to: '/receipts' })
      }
      setConfirm(null)
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  async function storeParts() {
    if (storing) return
    setStoring(true)
    const result = await store(receipt.id)
    setStoring(false)
    setConfirm(null)
    if (!result.ok) {
      setStoreError(result.message)
      return
    }
    toast.success(`Entrada ${folio}: las piezas ya están en el almacén`)
    if (expenseFromInvoice) await navigate({ to: '/expenses/new', state: { expenseFromInvoice } })
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <Link to="/receipts" className="-my-2.5 inline-flex min-h-11 justify-self-start items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Entradas
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">{folio}</h1>
            <ReceiptStatusBadge status={receipt.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {receipt.supplierInvoice ? `Factura ${receipt.supplierInvoice}, ` : ''}
            {formatDay(receipt.receivedOn)}
          </p>
        </div>
        <div className="flex gap-2">
          {receipt.status === 'draft' ? (
            <>
              <Button variant="outline" onClick={() => setConfirm('delete')}>
                <Trash2 aria-hidden /> Borrar
              </Button>
              <Button variant="outline" asChild>
                <Link to="/receipts/$receiptId/edit" params={{ receiptId: receipt.id }}>
                  <Pencil aria-hidden /> Editar
                </Link>
              </Button>
            </>
          ) : receipt.status === 'applied' && can(me.role, 'inventory.manage') ? (
            <Button variant="outline" onClick={() => setConfirm('cancel')}>
              <Ban aria-hidden /> Cancelar entrada
            </Button>
          ) : null}
        </div>
      </div>

      {receipt.status === 'draft' ? (
        <section
          role={storeError ? 'alert' : undefined}
          aria-label="Falta meter las piezas"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <div className="flex min-w-0 items-start gap-2.5 sm:flex-1">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <div>
              <p className="font-semibold">
                {storeError ? 'La entrada se guardó, pero las piezas todavía no entran al almacén' : 'Las piezas todavía no entran al almacén'}
              </p>
              {storeError ? <p>{storeError}. No la captures otra vez: solo falta este paso.</p> : null}
              {expenseFromInvoice ? <p>Después se abre el gasto de la misma factura.</p> : null}
            </div>
          </div>
          <Button className="max-sm:w-full" onClick={() => setConfirm('apply')}>
            <PackagePlus aria-hidden /> Meter al almacén
          </Button>
        </section>
      ) : null}

      <FormCard>
        <FormPart>
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div className="grid content-start gap-1">
              <span className="text-muted-foreground">Proveedor</span>
              <Link
                to="/suppliers/$supplierId"
                params={{ supplierId: receipt.supplier.id }}
                className="justify-self-start text-base font-semibold hover:underline touch:-my-2 touch:py-2.5"
              >
                {receipt.supplier.name}
              </Link>
            </div>
            <div className="grid content-start gap-1 max-sm:border-t max-sm:pt-4">
              <span className="text-muted-foreground">{receipt.paymentTerms === 'credit' ? 'A crédito' : 'De contado'}</span>
              <span className="text-base font-semibold tabular-nums">{formatMoney(receipt.purchaseTotal)}</span>
              {receipt.paymentTerms === 'credit' && receipt.dueOn ? (
                <span className="text-muted-foreground">Vence el {formatDay(receipt.dueOn)}</span>
              ) : null}
            </div>
          </div>
        </FormPart>
        <FormPart title="Refacciones">
          <div className="text-sm">
            <ul className="divide-y border-y">
              {receipt.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <Link
                      to="/parts/$partId"
                      params={{ partId: l.part.id }}
                      className="font-medium wrap-anywhere hover:underline touch:-my-3 touch:inline-block touch:py-3"
                    >
                      {l.part.name}
                    </Link>
                    <div className="text-muted-foreground">
                      <span className="font-mono text-xs">{l.part.code}</span> {[l.part.brandName, l.part.partNumber].filter(Boolean).join(' ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="font-medium">{formatMoney(l.amount)}</div>
                    <div className="text-muted-foreground">
                      {formatPartQuantity(l.quantity, l.part.unit)} × {formatCost(l.unitCost)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 pt-3 tabular-nums sm:ml-auto sm:w-72">
              <dt className="text-muted-foreground">Sin IVA</dt>
              <dd className="text-right">{formatMoney(receipt.total)}</dd>
              <dt className="text-muted-foreground">{receipt.invoiceTotal ? 'Total de la factura' : 'Con IVA'}</dt>
              <dd className="text-right font-semibold">{formatMoney(receipt.purchaseTotal)}</dd>
            </dl>
          </div>
        </FormPart>
      </FormCard>

      <ul className="grid gap-1 text-sm text-muted-foreground">
        <li>
          Capturó {receipt.createdBy.name} el {dateTime.format(receipt.createdAt)}
        </li>
        {receipt.appliedBy && receipt.appliedAt ? (
          <li>
            {receipt.appliedBy.name} metió las piezas al almacén el {dateTime.format(receipt.appliedAt)}
          </li>
        ) : null}
        {receipt.cancelledBy && receipt.cancelledAt ? (
          <li className="text-destructive">
            Canceló {receipt.cancelledBy.name} el {dateTime.format(receipt.cancelledAt)}: {receipt.cancelReason}
          </li>
        ) : null}
        {receipt.notes ? <li className="whitespace-pre-line">{receipt.notes}</li> : null}
      </ul>

      <StoreReceiptDialog
        open={confirm === 'apply'}
        busy={storing}
        count={receipt.lines.length}
        supplierName={receipt.supplier.name}
        total={receipt.purchaseTotal}
        dueOn={receipt.paymentTerms === 'credit' ? receipt.dueOn : null}
        expected={expected}
        onClose={() => setConfirm(null)}
        onConfirm={() => void storeParts()}
      />
      <Dialog open={confirm === 'cancel' || confirm === 'delete'} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === 'cancel' ? `¿Cancelar la entrada ${folio}?` : `¿Borrar el borrador ${folio}?`}
            </DialogTitle>
            <DialogDescription>
              {confirm === 'cancel'
                ? 'Las piezas se restan del almacén y vuelve el costo anterior. Se guarda quién la canceló y por qué.'
                : 'Se borra por completo. No cambia nada en el almacén.'}
            </DialogDescription>
          </DialogHeader>
          {confirm === 'cancel' ? (
            <Textarea aria-label="Motivo de la cancelación" placeholder="Motivo (obligatorio)" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Volver
            </Button>
            <Button
              variant="destructive"
              disabled={busy || (confirm === 'cancel' && !reason.trim())}
              onClick={run}
            >
              {confirm === 'cancel' ? 'Cancelar entrada' : 'Borrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

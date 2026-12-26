import { formatCost, formatMoney, formatQuantity, formatReceiptNumber, PART_UNIT_LABELS, type Receipt } from '@erp/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Ban, CheckCircle2, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { expectedText, useExpectedParts } from './expected-parts'
import { useApplyReceipt, useCancelReceipt, useDeleteReceipt } from './api'
import { canManageInventory } from './permissions'
import { formatDay, ReceiptStatusBadge } from './receipts-page'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })

type Confirm = 'apply' | 'cancel' | 'delete' | null

export function ReceiptDetailPage({ receipt }: { receipt: Receipt }) {
  const me = useCurrentUser()
  const navigate = useNavigate()
  const apply = useApplyReceipt()
  const cancel = useCancelReceipt()
  const remove = useDeleteReceipt()
  const expected = useExpectedParts(receipt.status === 'draft' ? receipt.supplier.id : '').filter((r) =>
    receipt.lines.some((l) => l.part.id === r.part.id),
  )
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [reason, setReason] = useState('')
  const busy = apply.isPending || cancel.isPending || remove.isPending
  const folio = formatReceiptNumber(receipt.number)

  async function run() {
    try {
      if (confirm === 'apply') {
        await apply.mutateAsync(receipt.id)
        toast.success(`Entrada ${folio} aplicada: existencias y costos actualizados`)
      } else if (confirm === 'cancel') {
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

  return (
    <div className="grid gap-6">
      <Link to="/receipts" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Entradas
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
            Entrada <span className="font-mono">{folio}</span> <ReceiptStatusBadge status={receipt.status} />
          </h1>
          <p className="text-muted-foreground">
            {formatDay(receipt.receivedOn)}
            {' · '}
            <Link to="/suppliers/$supplierId" params={{ supplierId: receipt.supplier.id }} className="hover:underline">
              {receipt.supplier.name}
            </Link>
            {receipt.supplierInvoice ? ` · factura ${receipt.supplierInvoice}` : ''}
            {' · '}
            {receipt.paymentTerms === 'credit' && receipt.dueOn ? `Crédito, vence el ${formatDay(receipt.dueOn)}` : 'Contado'}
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
              <Button onClick={() => setConfirm('apply')}>
                <CheckCircle2 aria-hidden /> Aplicar
              </Button>
            </>
          ) : receipt.status === 'applied' && canManageInventory(me.role) ? (
            <Button variant="outline" onClick={() => setConfirm('cancel')}>
              <Ban aria-hidden /> Cancelar entrada
            </Button>
          ) : null}
        </div>
      </div>

      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Refacción</TableHead>
              <TableHead className="text-right">Cantidad</TableHead>
              <TableHead className="text-right">Costo unitario</TableHead>
              <TableHead className="text-right">Importe</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {receipt.lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  <Link to="/parts/$partId" params={{ partId: l.part.id }} className="font-medium hover:underline">
                    {l.part.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    <span className="font-mono">{l.part.code}</span> {[l.part.brandName, l.part.partNumber].filter(Boolean).join(' ')}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums whitespace-nowrap">
                  {formatQuantity(l.quantity)} {PART_UNIT_LABELS[l.part.unit].toLowerCase()}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatCost(l.unitCost)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(l.amount)}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell colSpan={3} className="text-right font-medium">
                Total sin IVA
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{formatMoney(receipt.total)}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell colSpan={3} className="text-right font-medium">
                {receipt.invoiceTotal ? 'Total de la factura' : 'Total con IVA'}
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{formatMoney(receipt.purchaseTotal)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <ul className="grid gap-1 text-sm text-muted-foreground">
        <li>
          Capturó {receipt.createdBy.name} el {dateTime.format(receipt.createdAt)}
        </li>
        {receipt.appliedBy && receipt.appliedAt ? (
          <li>
            Aplicó {receipt.appliedBy.name} el {dateTime.format(receipt.appliedAt)}
          </li>
        ) : null}
        {receipt.cancelledBy && receipt.cancelledAt ? (
          <li className="text-destructive">
            Canceló {receipt.cancelledBy.name} el {dateTime.format(receipt.cancelledAt)}: {receipt.cancelReason}
          </li>
        ) : null}
        {receipt.notes ? <li className="whitespace-pre-line">{receipt.notes}</li> : null}
      </ul>

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === 'apply' ? `¿Aplicar la entrada ${folio}?` : confirm === 'cancel' ? `¿Cancelar la entrada ${folio}?` : `¿Borrar el borrador ${folio}?`}
            </DialogTitle>
            <DialogDescription>
              {confirm === 'apply'
                ? 'Se sumarán las existencias y se actualizará el último costo (y los precios con margen) de cada refacción. Ya no se podrá editar.'
                : confirm === 'cancel'
                  ? 'Se restarán las existencias que sumó y el costo regresará al anterior. Queda registrado quién la canceló y por qué.'
                  : 'El borrador no afectó existencias; se borra por completo.'}
            </DialogDescription>
          </DialogHeader>
          {confirm === 'apply' && expected.length ? (
            <div className="grid gap-1 rounded-md border p-3 text-sm">
              <p className="font-medium">Trae piezas pedidas para estas órdenes:</p>
              <ul className="grid gap-1">
                {expected.map((r) => (
                  <li key={r.id}>{expectedText(r)}</li>
                ))}
              </ul>
              <p className="text-muted-foreground">Se marcan como recibidas hasta donde alcance la cantidad.</p>
            </div>
          ) : null}
          {confirm === 'cancel' ? (
            <Textarea aria-label="Motivo de la cancelación" placeholder="Motivo (obligatorio)" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Volver
            </Button>
            <Button
              variant={confirm === 'apply' ? 'default' : 'destructive'}
              disabled={busy || (confirm === 'cancel' && !reason.trim())}
              onClick={run}
            >
              {confirm === 'apply' ? 'Aplicar' : confirm === 'cancel' ? 'Cancelar entrada' : 'Borrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

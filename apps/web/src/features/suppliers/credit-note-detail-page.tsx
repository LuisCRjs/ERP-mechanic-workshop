import {
  type ApplyCreditNoteFormValues,
  type ApplyCreditNoteInput,
  applyCreditNoteSchema,
  CREDIT_NOTE_LINE_KIND_LABELS,
  type CreditNote,
  formatCreditNoteNumber,
  formatMoney,
  formatPayableNumber,
  formatQuantity,
  formatReceiptNumber,
  fromHundredths,
  toHundredths,
  can,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Ban, HandCoins } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { DataList, SubLine } from '@/components/data-list'
import { Summary, SummaryItem, Totals } from '@/components/summary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { formatDay } from '@/features/inventory/receipts-page'
import { showServerErrors } from '@/features/orders/server-errors'
import { readApiError } from '@/lib/api'
import { payablesQueryOptions, useApplyCreditNote, useCancelCreditNote } from './api'
import { AllocationsTable, allocatedTotal, distribute } from './allocations'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })

/** Nota de crédito: renglones (devoluciones y descuentos), a qué se abonó y lo que queda a favor. */
export function CreditNoteDetailPage({ note }: { note: CreditNote }) {
  const me = useCurrentUser()
  const [applying, setApplying] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const folio = formatCreditNoteNumber(note.number)
  const hasAvailable = toHundredths(note.available) > 0
  const returnsParts = note.lines.some((l) => l.kind === 'return')

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <Link to="/credit-notes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline touch:min-h-11 justify-self-start">
        <ArrowLeft className="size-4" aria-hidden /> Notas de crédito
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight">
            Nota de crédito <span className="font-mono">{folio}</span>
            {note.cancelled ? <Badge variant="destructive">Cancelada</Badge> : null}
          </h1>
          <p className="text-muted-foreground">
            {formatDay(note.issuedOn)}
            {' · '}
            <Link to="/suppliers/$supplierId" params={{ supplierId: note.supplier.id }} className="inline-flex items-center hover:underline touch:min-h-11">
              {note.supplier.name}
            </Link>
            {note.supplierInvoice ? ` · folio ${note.supplierInvoice}` : ''}
          </p>
        </div>
        {note.cancelled ? null : (
          <div className="flex flex-wrap gap-2">
            {hasAvailable ? (
              <Button onClick={() => setApplying(true)}>
                <HandCoins aria-hidden /> Usar lo que hay a favor
              </Button>
            ) : null}
            {can(me.role, 'suppliers.cancel') ? (
              <Button variant="outline" onClick={() => setCancelling(true)}>
                <Ban aria-hidden /> Cancelar nota
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <Summary>
        <SummaryItem label="Total" value={formatMoney(note.total)} />
        <SummaryItem label="Usado en facturas" value={formatMoney(note.applied)} />
        <SummaryItem label="A favor" value={formatMoney(note.available)} />
      </Summary>

      <DataList
        label="Qué incluye la nota"
        rows={note.lines}
        rowKey={(l) => String(note.lines.indexOf(l))}
        empty={null}
        columns={[
          {
            header: 'Qué incluye',
            slot: 'title',
            cell: (l) => (
              <>
                {l.description}
                {l.kind === 'return' && l.part ? (
                  <SubLine>
                    {formatQuantity(l.quantity ?? '0')} × {l.part.code} · {l.part.name}
                    {l.receipt ? (
                      <>
                        {' '}
                        de la entrada{' '}
                        <Link to="/receipts/$receiptId" params={{ receiptId: l.receipt.id }} className="font-mono underline underline-offset-4">
                          {formatReceiptNumber(l.receipt.number)}
                        </Link>
                      </>
                    ) : null}
                  </SubLine>
                ) : null}
              </>
            ),
          },
          { header: 'Tipo', slot: 'detail', cell: (l) => CREDIT_NOTE_LINE_KIND_LABELS[l.kind] },
          { header: 'Importe sin IVA', slot: 'amount', align: 'right', cell: (l) => formatMoney(l.amount) },
        ]}
        footer={
          <Totals
            rows={[
              { label: 'Subtotal', value: formatMoney(note.subtotal) },
              { label: 'IVA', value: formatMoney(note.tax) },
              { label: 'Total', value: formatMoney(note.total), strong: true },
            ]}
          />
        }
      />

      <section className="grid gap-2">
        <h2 className="font-medium">Abonos a facturas</h2>
        {note.allocations.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no se usa para bajar ninguna factura.</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {note.allocations.map((a, i) => (
              <li key={i}>
                {a.kind === 'expense' ? (
                  <Link to="/expenses/$expenseId" params={{ expenseId: a.documentId }} className="font-mono hover:underline">
                    {formatPayableNumber(a.kind, a.documentNumber)}
                  </Link>
                ) : (
                  <Link to="/receipts/$receiptId" params={{ receiptId: a.documentId }} className="font-mono hover:underline">
                    {formatPayableNumber(a.kind, a.documentNumber)}
                  </Link>
                )}{' '}
                <span className="font-medium tabular-nums">{formatMoney(a.amount)}</span>
                <span className="text-muted-foreground">
                  {' '}
                  · {a.createdBy}, {dateTime.format(a.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {note.cancelled && note.allocations.length ? <p className="text-sm text-muted-foreground">La nota está cancelada, así que esto ya no cuenta.</p> : null}
      </section>

      <ul className="grid gap-1 text-sm text-muted-foreground">
        <li>
          Registró {note.createdBy.name} el {dateTime.format(note.createdAt)}
        </li>
        {note.cfdiUuid ? (
          <li>
            Folio fiscal <span className="font-mono text-xs">{note.cfdiUuid}</span>
          </li>
        ) : null}
        {note.cancelledAt ? (
          <li className="text-destructive">
            Cancelada el {dateTime.format(note.cancelledAt)}: {note.cancelReason}
          </li>
        ) : null}
        {note.notes ? <li className="whitespace-pre-line">{note.notes}</li> : null}
      </ul>

      <ApplyDialog note={note} open={applying} onClose={() => setApplying(false)} />
      <CancelDialog note={note} open={cancelling} returnsParts={returnsParts} onClose={() => setCancelling(false)} />
    </div>
  )
}

/** Abona lo que queda a favor a facturas del proveedor que se deben. */
function ApplyDialog({ note, open, onClose }: { note: CreditNote; open: boolean; onClose: () => void }) {
  const apply = useApplyCreditNote()
  const { data: payables = [] } = useQuery({ ...payablesQueryOptions({ supplierId: note.supplier.id }), enabled: open })
  const form = useForm<ApplyCreditNoteFormValues, unknown, ApplyCreditNoteInput>({ resolver: zodResolver(applyCreditNoteSchema) })
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = form

  useEffect(() => {
    if (!open) return
    const amounts = distribute(note.available, payables)
    reset({ allocations: payables.map((p, i) => ({ kind: p.kind, documentId: p.documentId, amount: amounts[i] ?? '' })) })
  }, [open, payables, note.available, reset])

  const sum = allocatedTotal(watch('allocations'))

  const onSubmit = handleSubmit(async (data) => {
    try {
      await apply.mutateAsync({ id: note.id, data })
      toast.success(`Se abonaron ${formatMoney(fromHundredths(sum))}`)
      onClose()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Usar lo que hay a favor</DialogTitle>
          <DialogDescription>
            Quedan {formatMoney(note.available)} de la nota {formatCreditNoteNumber(note.number)}. Se sugiere cubrir primero las facturas más antiguas.
          </DialogDescription>
        </DialogHeader>
        {payables.length === 0 ? (
          <p className="text-sm text-muted-foreground">No le debes ninguna factura a {note.supplier.name}: el dinero sigue a favor.</p>
        ) : (
          <form id="apply-note-form" onSubmit={onSubmit} noValidate className="grid gap-3">
            <AllocationsTable payables={payables} field={(i) => register(`allocations.${i}.amount`)} errors={errors.allocations} />
            <p className="text-right text-sm">
              Se abona <span className="font-semibold tabular-nums">{formatMoney(fromHundredths(sum))}</span>
            </p>
          </form>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Volver
          </Button>
          {payables.length ? (
            <Button type="submit" form="apply-note-form" disabled={isSubmitting || sum === 0}>
              {isSubmitting ? 'Guardando…' : 'Abonar'}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CancelDialog({ note, open, returnsParts, onClose }: { note: CreditNote; open: boolean; returnsParts: boolean; onClose: () => void }) {
  const cancel = useCancelCreditNote()
  const [reason, setReason] = useState('')
  async function run() {
    if (!reason.trim()) return
    try {
      await cancel.mutateAsync({ id: note.id, reason: reason.trim() })
      toast.success(`Nota ${formatCreditNoteNumber(note.number)} cancelada`)
      setReason('')
      onClose()
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Cancelar la nota {formatCreditNoteNumber(note.number)}?</DialogTitle>
          <DialogDescription>
            Vuelves a deber ese dinero en las facturas que bajó
            {returnsParts ? ' y las piezas devueltas regresan al almacén' : ''}. Se guarda quién la canceló y por qué.
          </DialogDescription>
        </DialogHeader>
        <Textarea aria-label="Motivo de la cancelación" placeholder="Motivo (obligatorio)" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Volver
          </Button>
          <Button variant="destructive" disabled={cancel.isPending || !reason.trim()} onClick={run}>
            Cancelar nota
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

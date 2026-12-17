import {
  type ApplyCreditNoteFormValues,
  type ApplyCreditNoteInput,
  applyCreditNoteSchema,
  canCancelCreditNotes,
  CREDIT_NOTE_LINE_KIND_LABELS,
  type CreditNote,
  formatCreditNoteNumber,
  formatMoney,
  formatPayableNumber,
  formatQuantity,
  formatReceiptNumber,
  fromHundredths,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Ban, HandCoins } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { formatDay } from '@/features/inventory/receipts-page'
import { showServerErrors } from '@/features/orders/server-errors'
import { readApiError } from '@/lib/api'
import { payablesQueryOptions, useApplyCreditNote, useCancelCreditNote } from './api'
import { distribute } from './payment-dialog'
import { Stat } from './payables-page'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })

/** Nota de crédito: conceptos (devoluciones y descuentos), a qué se abonó y lo que queda a favor. */
export function CreditNoteDetailPage({ note }: { note: CreditNote }) {
  const me = useCurrentUser()
  const [applying, setApplying] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const folio = formatCreditNoteNumber(note.number)
  const hasAvailable = toHundredths(note.available) > 0
  const returnsParts = note.lines.some((l) => l.kind === 'return')

  return (
    <div className="grid gap-6">
      <Link to="/credit-notes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Notas de crédito
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
            Nota de crédito <span className="font-mono">{folio}</span>
            {note.cancelled ? <Badge variant="destructive">Cancelada</Badge> : null}
          </h1>
          <p className="text-muted-foreground">
            {formatDay(note.issuedOn)}
            {' · '}
            <Link to="/suppliers/$supplierId" params={{ supplierId: note.supplier.id }} className="hover:underline">
              {note.supplier.name}
            </Link>
            {note.supplierInvoice ? ` · folio ${note.supplierInvoice}` : ''}
          </p>
        </div>
        {note.cancelled ? null : (
          <div className="flex gap-2">
            {hasAvailable ? (
              <Button onClick={() => setApplying(true)}>
                <HandCoins aria-hidden /> Aplicar saldo a favor
              </Button>
            ) : null}
            {canCancelCreditNotes(me.role) ? (
              <Button variant="outline" onClick={() => setCancelling(true)}>
                <Ban aria-hidden /> Cancelar nota
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-4">
        <Stat label="Total" value={formatMoney(note.total)} />
        <Stat label="Abonado a facturas" value={formatMoney(note.applied)} />
        <Stat label="A favor" value={formatMoney(note.available)} />
      </div>

      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Concepto</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">Importe sin IVA</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {note.lines.map((l, i) => (
              <TableRow key={i}>
                <TableCell>
                  {l.description}
                  {l.kind === 'return' && l.part ? (
                    <div className="text-xs text-muted-foreground">
                      {formatQuantity(l.quantity ?? '0')} × {l.part.code} · {l.part.name}
                      {l.receipt ? (
                        <>
                          {' '}
                          de la entrada{' '}
                          <Link to="/receipts/$receiptId" params={{ receiptId: l.receipt.id }} className="font-mono hover:underline">
                            {formatReceiptNumber(l.receipt.number)}
                          </Link>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell>{CREDIT_NOTE_LINE_KIND_LABELS[l.kind]}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(l.amount)}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell colSpan={2} className="text-right font-medium">
                Subtotal
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(note.subtotal)}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell colSpan={2} className="text-right font-medium">
                IVA
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(note.tax)}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell colSpan={2} className="text-right font-medium">
                Total
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{formatMoney(note.total)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <section className="grid gap-2">
        <h2 className="font-medium">Abonos a facturas</h2>
        {note.allocations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No se ha abonado a ninguna factura.</p>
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
        {note.cancelled && note.allocations.length ? <p className="text-sm text-muted-foreground">Por estar cancelada, estos abonos ya no cuentan.</p> : null}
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

/** Abona lo que queda a favor a facturas del proveedor con saldo. */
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

  const allocations = watch('allocations') ?? []
  const sum = allocations.reduce((s, a) => s + (/^\d+(\.\d{1,2})?$/.test(String(a.amount)) ? toHundredths(String(a.amount)) : 0), 0)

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
          <DialogTitle>Aplicar saldo a favor</DialogTitle>
          <DialogDescription>
            Quedan {formatMoney(note.available)} de la nota {formatCreditNoteNumber(note.number)}. Se propone abonarlos de la factura más antigua a la más nueva.
          </DialogDescription>
        </DialogHeader>
        {payables.length === 0 ? (
          <p className="text-sm text-muted-foreground">{note.supplier.name} no tiene facturas por pagar: el saldo sigue a favor.</p>
        ) : (
          <form id="apply-note-form" onSubmit={onSubmit} noValidate className="grid gap-3">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-1 font-normal">Factura</th>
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
            Las facturas a las que se abonó recuperan ese saldo
            {returnsParts ? ' y las piezas devueltas regresan al almacén' : ''}. Queda registrado quién la canceló y por qué.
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

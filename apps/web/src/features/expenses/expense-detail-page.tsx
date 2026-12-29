import { EXPENSE_CATEGORY_LABELS, type Expense, formatExpenseNumber, formatMoney, fromHundredths, toHundredths, can } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Ban, Pencil } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { DataList } from '@/components/data-list'
import { Totals } from '@/components/summary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { formatDay } from '@/features/inventory/receipts-page'
import { readApiError } from '@/lib/api'
import { useCancelExpense } from './api'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })

export function ExpenseDetailPage({ expense }: { expense: Expense }) {
  const me = useCurrentUser()
  const cancel = useCancelExpense()
  const [confirm, setConfirm] = useState(false)
  const [reason, setReason] = useState('')
  const folio = formatExpenseNumber(expense.number)
  const hasPayments = toHundredths(expense.paid) > 0
  const balance = toHundredths(expense.total) - toHundredths(expense.paid)

  async function run() {
    if (!reason.trim()) return
    try {
      await cancel.mutateAsync({ id: expense.id, reason: reason.trim() })
      toast.success(`Gasto ${folio} cancelado`)
      setConfirm(false)
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <Link to="/expenses" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline touch:min-h-11 justify-self-start">
        <ArrowLeft className="size-4" aria-hidden /> Gastos
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight">
            Gasto <span className="font-mono">{folio}</span>
            {expense.cancelled ? <Badge variant="destructive">Cancelado</Badge> : <Badge variant="outline">{EXPENSE_CATEGORY_LABELS[expense.category]}</Badge>}
          </h1>
          <p className="text-muted-foreground">
            {formatDay(expense.spentOn)}
            {' · '}
            <Link to="/suppliers/$supplierId" params={{ supplierId: expense.supplier.id }} className="inline-flex items-center hover:underline touch:min-h-11">
              {expense.supplier.name}
            </Link>
            {expense.supplierInvoice ? ` · factura ${expense.supplierInvoice}` : ''}
            {' · '}
            {expense.paymentTerms === 'credit' && expense.dueOn ? `Crédito, vence el ${formatDay(expense.dueOn)}` : 'Contado'}
          </p>
        </div>
        {expense.cancelled ? null : (
          <div className="flex flex-wrap gap-2">
            {hasPayments ? null : (
              <Button variant="outline" asChild>
                <Link to="/expenses/$expenseId/edit" params={{ expenseId: expense.id }}>
                  <Pencil aria-hidden /> Editar
                </Link>
              </Button>
            )}
            {can(me.role, 'expenses.cancel') ? (
              <Button variant="outline" disabled={hasPayments} title={hasPayments ? 'Tiene pagos: cancélalos primero' : undefined} onClick={() => setConfirm(true)}>
                <Ban aria-hidden /> Cancelar gasto
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <DataList
        label="En qué se gastó"
        rows={expense.lines}
        rowKey={(l) => String(expense.lines.indexOf(l))}
        empty={null}
        columns={[
          { header: 'En qué se gastó', slot: 'title', cell: (l) => l.description },
          { header: 'Importe sin IVA', slot: 'amount', align: 'right', cell: (l) => formatMoney(l.amount) },
        ]}
        footer={
          <Totals
            rows={[
              { label: 'Subtotal', value: formatMoney(expense.subtotal) },
              { label: 'IVA', value: formatMoney(expense.tax) },
              { label: 'Total', value: formatMoney(expense.total), strong: true },
              ...(expense.paymentTerms === 'credit' && !expense.cancelled
                ? [
                    { label: 'Pagado', value: formatMoney(expense.paid) },
                    { label: 'Debes', value: formatMoney(fromHundredths(balance)), strong: true },
                  ]
                : []),
            ]}
          />
        }
      />

      <ul className="grid gap-1 text-sm text-muted-foreground">
        <li>
          Registró {expense.createdBy.name} el {dateTime.format(expense.createdAt)}
        </li>
        {expense.cfdiUuid ? (
          <li>
            Folio fiscal <span className="font-mono text-xs">{expense.cfdiUuid}</span>
          </li>
        ) : null}
        {expense.cancelledAt ? (
          <li className="text-destructive">
            Cancelado el {dateTime.format(expense.cancelledAt)}: {expense.cancelReason}
          </li>
        ) : null}
        {expense.notes ? <li className="whitespace-pre-line">{expense.notes}</li> : null}
      </ul>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Cancelar el gasto {folio}?</DialogTitle>
            <DialogDescription>Ya no se toma en cuenta en los gastos{expense.paymentTerms === 'credit' ? ' y en Por pagar' : ''}. Se guarda quién lo canceló y por qué.</DialogDescription>
          </DialogHeader>
          <Textarea aria-label="Motivo de la cancelación" placeholder="Motivo (obligatorio)" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Volver
            </Button>
            <Button variant="destructive" disabled={cancel.isPending || !reason.trim()} onClick={run}>
              Cancelar gasto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

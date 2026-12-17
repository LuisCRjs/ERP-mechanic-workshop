import { type CreditNoteSummary, formatCreditNoteNumber, formatMoney, fromHundredths, toHundredths } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MessageRow } from '@/features/inventory/parts-page'
import { formatDay } from '@/features/inventory/receipts-page'
import { creditNotesQueryOptions } from './api'
import { Stat } from './payables-page'

/** Notas de crédito de proveedores: todas, o solo las que tienen saldo a favor. */
export function CreditNotesPage({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data = [], isPending, isError } = useQuery(creditNotesQueryOptions({ open: open || undefined }))
  const favor = data.reduce((s, n) => s + toHundredths(n.available), 0)
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notas de crédito</h1>
          <p className="text-muted-foreground">Devoluciones y descuentos de proveedores. Restan de lo que se les debe; lo que no se abona queda a favor.</p>
        </div>
        <Button asChild>
          <Link to="/credit-notes/new">
            <Plus aria-hidden /> Registrar nota de crédito
          </Link>
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Stat label="A favor del taller" value={formatMoney(fromHundredths(favor))} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={open} onChange={(e) => onOpenChange(e.target.checked)} />
          Solo con saldo a favor
        </label>
      </div>
      {isPending ? (
        <p className="text-muted-foreground">Cargando…</p>
      ) : isError ? (
        <p className="text-destructive">No se pudieron cargar las notas de crédito.</p>
      ) : (
        <CreditNotesTable notes={data} showSupplier empty={open ? 'No hay notas con saldo a favor.' : 'Aún no hay notas de crédito.'} />
      )}
    </div>
  )
}

export function CreditNotesTable({ notes, showSupplier = false, empty }: { notes: CreditNoteSummary[]; showSupplier?: boolean; empty: string }) {
  const columns = showSupplier ? 6 : 5
  return (
    <div className="rounded-lg border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nota</TableHead>
            {showSupplier ? <TableHead>Proveedor</TableHead> : null}
            <TableHead>Concepto</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Abonado</TableHead>
            <TableHead className="text-right">A favor</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {notes.length === 0 ? (
            <MessageRow columns={columns}>{empty}</MessageRow>
          ) : (
            notes.map((n) => (
              <TableRow key={n.id} className={n.cancelled ? 'text-muted-foreground' : undefined}>
                <TableCell className="whitespace-nowrap">
                  <Link to="/credit-notes/$creditNoteId" params={{ creditNoteId: n.id }} className="font-mono hover:underline">
                    {formatCreditNoteNumber(n.number)}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {formatDay(n.issuedOn)}
                    {n.supplierInvoice ? ` · ${n.supplierInvoice}` : ''}
                  </div>
                </TableCell>
                {showSupplier ? (
                  <TableCell>
                    <Link to="/suppliers/$supplierId" params={{ supplierId: n.supplier.id }} className="font-medium hover:underline">
                      {n.supplier.name}
                    </Link>
                  </TableCell>
                ) : null}
                <TableCell>
                  {n.description}
                  {n.cancelled ? (
                    <Badge variant="destructive" className="ml-2">
                      Cancelada
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell className={`text-right tabular-nums ${n.cancelled ? 'line-through' : ''}`}>{formatMoney(n.total)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(n.applied)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatMoney(n.available)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}

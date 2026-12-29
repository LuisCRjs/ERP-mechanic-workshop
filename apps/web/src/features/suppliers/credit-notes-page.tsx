import { type CreditNoteSummary, formatCreditNoteNumber, formatMoney, fromHundredths, toHundredths } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { DataList, InRows, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { FilterToggle } from '@/components/filter-toggle'
import { Summary, SummaryItem } from '@/components/summary'
import { Button } from '@/components/ui/button'
import { formatDay } from '@/features/inventory/receipts-page'
import { creditNotesQueryOptions } from './api'

/** Notas de crédito de proveedores: todas, o solo las que tienen dinero a favor. */
export function CreditNotesPage({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data, status } = useQuery(creditNotesQueryOptions({ open: open || undefined }))
  const favor = (data ?? []).reduce((s, n) => s + toHundredths(n.available), 0)
  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notas de crédito</h1>
          <p className="text-muted-foreground">Devoluciones y descuentos de tus proveedores.</p>
        </div>
        <Button className="max-sm:w-full" asChild>
          <Link to="/credit-notes/new">
            <Plus aria-hidden /> Registrar nota de crédito
          </Link>
        </Button>
      </div>
      {favor > 0 ? (
        <Summary>
          <SummaryItem label="A favor del taller" value={formatMoney(fromHundredths(favor))} />
        </Summary>
      ) : null}
      <div>
        <FilterToggle pressed={open} onChange={onOpenChange}>
          Solo con dinero a favor
        </FilterToggle>
      </div>
      <CreditNotesTable
        notes={data}
        status={status}
        showSupplier
        empty={
          open ? (
            <EmptyState title="No hay notas con dinero a favor" />
          ) : (
            <EmptyState title="Todavía no hay notas de crédito">Aquí van las devoluciones y descuentos de tus proveedores.</EmptyState>
          )
        }
      />
    </div>
  )
}

export function CreditNotesTable({
  notes,
  status,
  showSupplier = false,
  empty,
}: {
  notes: CreditNoteSummary[] | undefined
  status?: 'pending' | 'error' | 'success'
  showSupplier?: boolean
  empty: ReactNode
}) {
  return (
    <DataList
      label="Notas de crédito"
      rows={notes}
      rowKey={(n) => n.id}
      status={status}
      errorMessage="No se pudieron cargar las notas de crédito."
      empty={empty}
      rowClassName={(n) => (n.cancelled ? 'text-muted-foreground' : undefined)}
      columns={[
        {
          header: 'Nota',
          slot: 'title',
          cell: (n) => (
            <>
              <Link to="/credit-notes/$creditNoteId" params={{ creditNoteId: n.id }} className={`${rowLinkClass} font-mono whitespace-nowrap`}>
                {formatCreditNoteNumber(n.number)}
              </Link>
              <SubLine>
                {formatDay(n.issuedOn)}
                {n.supplierInvoice ? ` · ${n.supplierInvoice}` : ''}
              </SubLine>
            </>
          ),
        },
        showSupplier && { header: 'Proveedor', slot: 'detail', className: 'font-medium text-foreground!', cell: (n) => n.supplier.name },
        {
          header: 'Qué incluye',
          slot: 'extra',
          cell: (n) => (
            <>
              {n.description}
              {n.cancelled ? <SubLine className="text-destructive">Cancelada</SubLine> : null}
            </>
          ),
        },
        {
          header: 'Total',
          slot: 'amount',
          align: 'right',
          cell: (n) => <span className={n.cancelled ? 'line-through' : undefined}>{formatMoney(n.total)}</span>,
        },
        { header: 'Usado', slot: 'hidden', align: 'right', cell: (n) => formatMoney(n.applied) },
        {
          header: 'A favor',
          slot: 'side',
          align: 'right',
          cell: (n) => (
            <>
              <InTable>{formatMoney(n.available)}</InTable>
              {toHundredths(n.available) > 0 ? <InRows>A favor {formatMoney(n.available)}</InRows> : null}
            </>
          ),
        },
      ]}
    />
  )
}

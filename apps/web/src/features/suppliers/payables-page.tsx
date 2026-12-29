import { formatMoney, fromHundredths, toHundredths } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Undo2 } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { Summary, SummaryItem } from '@/components/summary'
import { Button } from '@/components/ui/button'
import { creditNotesQueryOptions, payablesQueryOptions } from './api'
import { PayablesTable } from './payables-table'

/** Lo que se debe a todos los proveedores, por fecha de vencimiento. */
export function PayablesPage() {
  const { data, status } = useQuery(payablesQueryOptions({}))
  const { data: favor = [] } = useQuery(creditNotesQueryOptions({ open: true }))
  const rows = data ?? []
  const credit = favor.reduce((s, n) => s + toHundredths(n.available), 0)
  const sum = (list: typeof rows) => list.reduce((s, p) => s + toHundredths(p.balance), 0)
  const overdue = sum(rows.filter((p) => p.overdue))
  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Por pagar</h1>
          <p className="text-muted-foreground">Lo que el taller les debe a los proveedores.</p>
        </div>
        <Button variant="outline" className="max-sm:w-full" asChild>
          <Link to="/credit-notes/new">
            <Undo2 aria-hidden /> Registrar nota de crédito
          </Link>
        </Button>
      </div>
      {rows.length || credit > 0 ? (
        <Summary
          note={
            credit > 0 ? (
              <>
                Tienes {formatMoney(fromHundredths(credit))} a favor en{' '}
                <Link to="/credit-notes" search={{ open: true }} className="font-medium text-foreground underline underline-offset-4">
                  notas de crédito
                </Link>
                .
              </>
            ) : null
          }
        >
          <SummaryItem label="Debes" value={formatMoney(fromHundredths(sum(rows)))} />
          <SummaryItem label="Ya venció" value={formatMoney(fromHundredths(overdue))} danger={overdue > 0} muted={overdue === 0} />
          <SummaryItem label="Facturas" value={String(rows.length)} />
        </Summary>
      ) : null}
      <PayablesTable
        payables={data}
        status={status}
        showSupplier
        empty={<EmptyState title="No le debes a nadie">Aquí salen las compras a crédito.</EmptyState>}
      />
    </div>
  )
}

import { formatMoney, formatPayableNumber, fromHundredths, type Payable, toHundredths } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { DataList, InRows, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { formatDay } from '@/features/inventory/receipts-page'
import { dueText } from '@/lib/dates'
import { cn } from '@/lib/utils'

/** Folio de la entrada o del gasto, que abre el documento. */
function DocumentLink({ payable: p, className }: { payable: Payable; className?: string }) {
  const folio = formatPayableNumber(p.kind, p.documentNumber)
  return p.kind === 'expense' ? (
    <Link to="/expenses/$expenseId" params={{ expenseId: p.documentId }} className={cn('font-mono', className)}>
      {folio}
    </Link>
  ) : (
    <Link to="/receipts/$receiptId" params={{ receiptId: p.documentId }} className={cn('font-mono', className)}>
      {folio}
    </Link>
  )
}

const origin = (p: Payable) => `${p.kind === 'expense' ? 'Gasto' : 'Entrada'} del ${formatDay(p.date)}`
/** Folio de la factura del proveedor, si se capturó. */
const InvoiceLine = ({ payable: p }: { payable: Payable }) => (p.supplierInvoice ? <SubLine>Factura {p.supplierInvoice}</SubLine> : null)
/** Lo que ya bajó la deuda: pagos y notas de crédito. */
const settled = (p: Payable) => toHundredths(p.paid) + toHundredths(p.credited)

/**
 * Facturas por pagar (entradas y gastos a crédito). Con `showSupplier` el renglón
 * abre al proveedor, que es donde se paga; dentro de su ficha abre el documento.
 */
export function PayablesTable({
  payables,
  status,
  showSupplier = false,
  empty,
}: {
  payables: Payable[] | undefined
  status?: 'pending' | 'error' | 'success'
  showSupplier?: boolean
  empty: ReactNode
}) {
  return (
    <DataList
      label="Facturas por pagar"
      rows={payables}
      rowKey={(p) => `${p.kind}:${p.documentId}`}
      status={status}
      errorMessage="No se pudo cargar lo que debes."
      empty={empty}
      columns={[
        showSupplier && {
          header: 'Proveedor',
          slot: 'title',
          cell: (p) => (
            <Link to="/suppliers/$supplierId" params={{ supplierId: p.supplier.id }} className={rowLinkClass}>
              {p.supplier.name}
            </Link>
          ),
        },
        {
          header: 'Documento',
          slot: showSupplier ? 'detail' : 'title',
          cell: (p) =>
            showSupplier ? (
              <>
                <InTable>
                  <DocumentLink payable={p} className="hover:underline" />
                </InTable>
                <InRows className="font-mono">{formatPayableNumber(p.kind, p.documentNumber)}</InRows>
                <SubLine className="@max-2xl/list:hidden">{origin(p)}</SubLine>
                <InvoiceLine payable={p} />
              </>
            ) : (
              <>
                <DocumentLink payable={p} className={rowLinkClass} />
                <SubLine>{origin(p)}</SubLine>
                <InvoiceLine payable={p} />
              </>
            ),
        },
        {
          header: 'Vence',
          slot: 'side',
          cell: (p) => (
            <>
              <InTable className="whitespace-nowrap">{formatDay(p.dueOn)}</InTable>
              <SubLine className={cn('whitespace-nowrap', p.overdue && 'text-destructive')}>{dueText(p.dueOn)}</SubLine>
            </>
          ),
        },
        { header: 'Total', slot: 'hidden', align: 'right', className: 'text-muted-foreground', cell: (p) => formatMoney(p.total) },
        {
          header: 'Pagado',
          slot: 'extra',
          align: 'right',
          cell: (p) => {
            const amount = settled(p)
            if (!amount) return <InTable className="text-muted-foreground">—</InTable>
            return (
              <>
                <InTable>{formatMoney(fromHundredths(amount))}</InTable>
                <InRows>
                  Pagado {formatMoney(fromHundredths(amount))} de {formatMoney(p.total)}
                </InRows>
                {toHundredths(p.credited) > 0 ? <SubLine className="whitespace-normal">{formatMoney(p.credited)} con notas de crédito</SubLine> : null}
              </>
            )
          },
        },
        { header: 'Debes', slot: 'amount', align: 'right', cell: (p) => formatMoney(p.balance) },
      ]}
    />
  )
}

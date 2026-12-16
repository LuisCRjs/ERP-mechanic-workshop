import { formatMoney, formatReceiptNumber, type Payable } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MessageRow } from '@/features/inventory/parts-page'
import { formatDay } from '@/features/inventory/receipts-page'

/** Facturas por pagar: entrada, factura del proveedor, vencimiento, total, pagado y saldo. */
export function PayablesTable({ payables, showSupplier = false, empty }: { payables: Payable[]; showSupplier?: boolean; empty: string }) {
  const columns = showSupplier ? 7 : 6
  return (
    <div className="rounded-lg border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            {showSupplier ? <TableHead>Proveedor</TableHead> : null}
            <TableHead>Entrada</TableHead>
            <TableHead>Factura</TableHead>
            <TableHead>Vence</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Pagado</TableHead>
            <TableHead className="text-right">Saldo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {payables.length === 0 ? (
            <MessageRow columns={columns}>{empty}</MessageRow>
          ) : (
            payables.map((p) => (
              <TableRow key={p.receiptId}>
                {showSupplier ? (
                  <TableCell>
                    <Link to="/suppliers/$supplierId" params={{ supplierId: p.supplier.id }} className="font-medium hover:underline">
                      {p.supplier.name}
                    </Link>
                  </TableCell>
                ) : null}
                <TableCell>
                  <Link to="/receipts/$receiptId" params={{ receiptId: p.receiptId }} className="font-mono hover:underline">
                    {formatReceiptNumber(p.receiptNumber)}
                  </Link>
                  <div className="text-xs text-muted-foreground">recibida {formatDay(p.receivedOn)}</div>
                </TableCell>
                <TableCell>{p.supplierInvoice ?? '—'}</TableCell>
                <TableCell className={`whitespace-nowrap ${p.overdue ? 'font-medium text-destructive' : ''}`}>
                  {formatDay(p.dueOn)}
                  {p.overdue ? <div className="text-xs">Vencida</div> : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(p.total)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(p.paid)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatMoney(p.balance)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}

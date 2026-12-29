import { type ComplementList, formatComplementNumber, formatInvoiceNumber, formatMoney, formatOrderNumber } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { Download, FileText } from 'lucide-react'
import { DataList, InTable, rowLinkClass, SubLine } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { formatDay } from '@/features/inventory/receipts-page'
import { dueText, today } from '@/lib/dates'
import { complementPdfUrl, complementXmlUrl } from './api'
import { InvoiceStatusText } from './invoice-status'

type Props = { data: ComplementList | undefined; status: 'pending' | 'error' | 'success' }

/** Cobros a los que les falta complemento de pago (de cualquier mes) y los hechos en el mes. */
export function ComplementsList({ data, status }: Props) {
  return (
    <div className="grid grid-cols-1 gap-6">
      <p className="text-muted-foreground">Uno por cada pago de las facturas que se pagan después.</p>
      {data?.missing.length ? (
        <section className="grid grid-cols-1 gap-3">
          <h2 className="text-lg font-semibold">Faltan por hacer</h2>
          <DataList
            label="Complementos por hacer"
            rows={data.missing}
            rowKey={(m) => m.paymentId}
            empty={null}
            columns={[
              {
                header: 'Factura',
                slot: 'title',
                cell: (m) => (
                  <>
                    <Link to="/orders/$orderId" params={{ orderId: m.orderId }} search={{ tab: 'payments' }} className={`font-mono whitespace-nowrap ${rowLinkClass}`}>
                      {formatInvoiceNumber(m.invoiceNumber)}
                    </Link>
                    <SubLine>
                      Orden <span className="font-mono whitespace-nowrap">{formatOrderNumber(m.orderNumber)}</span>
                    </SubLine>
                  </>
                ),
              },
              { header: 'Cliente', slot: 'detail', cell: (m) => m.legalName },
              { header: 'Pagó el', slot: 'extra', className: 'whitespace-nowrap', cell: (m) => formatDay(m.paidOn) },
              {
                header: 'Vence',
                slot: 'extra',
                className: 'whitespace-nowrap',
                cell: (m) => (
                  <span className={m.dueOn < today() ? 'text-destructive' : 'text-warning'}>
                    {dueText(m.dueOn)}
                  </span>
                ),
              },
              { header: 'Pago', slot: 'amount', align: 'right', cell: (m) => formatMoney(m.amount) },
            ]}
          />
        </section>
      ) : null}
      <section className="grid grid-cols-1 gap-3">
        <h2 className="text-lg font-semibold">Hechos en el mes</h2>
        <DataList
          label="Complementos hechos"
          rows={data?.items}
          rowKey={(c) => c.id}
          status={status}
          errorMessage="No se pudieron cargar los complementos."
          rowClassName={(c) => (c.status === 'cancelled' ? 'text-muted-foreground' : undefined)}
          empty={<EmptyState title="No hay complementos este mes">Se hacen en la orden, en Cobros.</EmptyState>}
          columns={[
            {
              header: 'Complemento',
              slot: 'title',
              cell: (c) => (
                <>
                  <Link to="/orders/$orderId" params={{ orderId: c.orderId }} search={{ tab: 'payments' }} className={`font-mono whitespace-nowrap ${rowLinkClass}`}>
                    {formatComplementNumber(c.number)}
                  </Link>
                  <SubLine>
                    Factura <span className="font-mono whitespace-nowrap">{formatInvoiceNumber(c.invoiceNumber)}</span>
                  </SubLine>
                </>
              ),
            },
            { header: 'Cliente', slot: 'detail', cell: (c) => c.receiver.legalName },
            { header: 'Estado', slot: 'extra', className: 'whitespace-nowrap', cell: (c) => <InvoiceStatusText invoice={c} kind="complement" /> },
            { header: 'Pagó el', slot: 'extra', className: 'whitespace-nowrap', cell: (c) => formatDay(c.paidOn) },
            {
              header: 'Pago',
              slot: 'amount',
              align: 'right',
              cell: (c) => <span className={c.status === 'cancelled' ? 'line-through' : undefined}>{formatMoney(c.amount)}</span>,
            },
            {
              header: 'Descargar',
              hideHeader: true,
              slot: 'action',
              cell: (c) => (
                <span className="flex">
                  <Button variant="ghost" size="icon" asChild>
                    <a href={complementPdfUrl(c.id)} target="_blank" rel="noreferrer" aria-label={`Ver PDF de ${formatComplementNumber(c.number)}`}>
                      <FileText aria-hidden />
                    </a>
                  </Button>
                  <InTable>
                    <Button variant="ghost" size="icon" asChild>
                      <a href={complementXmlUrl(c.id)} download aria-label={`Descargar XML de ${formatComplementNumber(c.number)}`}>
                        <Download aria-hidden />
                      </a>
                    </Button>
                  </InTable>
                </span>
              ),
            },
          ]}
        />
      </section>
    </div>
  )
}

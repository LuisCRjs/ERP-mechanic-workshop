import { type Invoice, INVOICE_STATUS_LABELS, type InvoiceStatus } from '@erp/shared'
import { Ban, CircleAlert, CircleCheck, Clock, type LucideIcon } from 'lucide-react'

const STYLE: Record<InvoiceStatus, { icon: LucideIcon; tone: string }> = {
  pending: { icon: Clock, tone: 'text-warning' },
  failed: { icon: CircleAlert, tone: 'text-destructive' },
  valid: { icon: CircleCheck, tone: 'text-success' },
  cancel_pending: { icon: Clock, tone: 'text-warning' },
  cancelled: { icon: Ban, tone: 'text-muted-foreground' },
}

/** En qué va la factura, con ícono y texto; avisa si es de prueba. */
export function InvoiceStatusText({ invoice }: { invoice: Pick<Invoice, 'status' | 'test'> }) {
  const { icon: Icon, tone } = STYLE[invoice.status]
  return (
    <span className={`inline-flex items-center gap-1 text-sm ${tone}`}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {INVOICE_STATUS_LABELS[invoice.status]}
      {invoice.test ? <span className="text-muted-foreground">· de prueba</span> : null}
    </span>
  )
}

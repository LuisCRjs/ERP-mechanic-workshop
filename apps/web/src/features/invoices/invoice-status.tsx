import { type Invoice, INVOICE_STATUS_LABELS, type InvoiceStatus } from '@erp/shared'
import { Ban, CircleAlert, CircleCheck, Clock, type LucideIcon } from 'lucide-react'

const STYLE: Record<InvoiceStatus, { icon: LucideIcon; tone: string }> = {
  pending: { icon: Clock, tone: 'text-warning' },
  failed: { icon: CircleAlert, tone: 'text-destructive' },
  valid: { icon: CircleCheck, tone: 'text-success' },
  cancel_pending: { icon: Clock, tone: 'text-warning' },
  cancelled: { icon: Ban, tone: 'text-muted-foreground' },
}

/** Lo que en un complemento de pago se dice distinto. */
const COMPLEMENT_LABELS: Partial<Record<InvoiceStatus, string>> = { failed: 'No se pudo hacer', cancelled: 'Cancelado' }

/** En qué va la factura o el complemento, con ícono y texto; avisa si es de prueba. */
export function InvoiceStatusText({ invoice, kind = 'invoice' }: { invoice: Pick<Invoice, 'status' | 'test'>; kind?: 'invoice' | 'complement' }) {
  const { icon: Icon, tone } = STYLE[invoice.status]
  return (
    <span className={`inline-flex items-center gap-1 text-sm ${tone}`}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {(kind === 'complement' && COMPLEMENT_LABELS[invoice.status]) || INVOICE_STATUS_LABELS[invoice.status]}
      {invoice.test ? <span className="text-muted-foreground">· de prueba</span> : null}
    </span>
  )
}

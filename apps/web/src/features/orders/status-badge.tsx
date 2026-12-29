import { ORDER_STATUS_LABELS, type OrderStatus } from '@erp/shared'
import {
  Ban,
  CheckCheck,
  CircleCheck,
  ClipboardList,
  FilePen,
  Hourglass,
  type LucideIcon,
  Stethoscope,
  ThumbsUp,
  Wrench,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'

/** El color dice a quién le toca: taller, mostrador, cliente, lista o cerrada. */
const TONES = {
  work: 'border-transparent bg-brand-soft text-brand',
  counter: 'border-transparent bg-primary text-primary-foreground',
  client: 'border-warning/40 bg-warning/5 text-warning',
  ready: 'border-success/40 bg-success/5 text-success',
  closed: 'border-border text-muted-foreground',
  cancelled: 'border-destructive/40 text-destructive',
} as const

type Look = { label: string; icon: LucideIcon; tone: keyof typeof TONES }

const LOOKS: Record<OrderStatus, Look> = {
  reception: { label: ORDER_STATUS_LABELS.reception, icon: ClipboardList, tone: 'work' },
  diagnosis: { label: ORDER_STATUS_LABELS.diagnosis, icon: Stethoscope, tone: 'work' },
  quote: { label: ORDER_STATUS_LABELS.quote, icon: FilePen, tone: 'work' },
  approved: { label: ORDER_STATUS_LABELS.approved, icon: ThumbsUp, tone: 'work' },
  in_progress: { label: ORDER_STATUS_LABELS.in_progress, icon: Wrench, tone: 'work' },
  finished: { label: ORDER_STATUS_LABELS.finished, icon: CircleCheck, tone: 'ready' },
  delivered: { label: ORDER_STATUS_LABELS.delivered, icon: CheckCheck, tone: 'closed' },
  cancelled: { label: ORDER_STATUS_LABELS.cancelled, icon: Ban, tone: 'cancelled' },
}
const TO_QUOTE: Look = { label: 'Por cotizar', icon: FilePen, tone: 'counter' }
const AWAITING: Look = { label: 'Espera al cliente', icon: Hourglass, tone: 'client' }

/**
 * Etiqueta del estado. Con `quoteSentAt` (null o fecha), una cotización dice si
 * falta armarla o si espera al cliente; sin ese dato (vista del mecánico) solo
 * dice "Cotización".
 */
export function OrderStatusBadge({ status, quoteSentAt }: { status: OrderStatus; quoteSentAt?: Date | null }) {
  const look = status === 'quote' && quoteSentAt !== undefined ? (quoteSentAt ? AWAITING : TO_QUOTE) : LOOKS[status]
  const Icon = look.icon
  return (
    <Badge variant="outline" className={TONES[look.tone]}>
      <Icon aria-hidden />
      {look.label}
    </Badge>
  )
}

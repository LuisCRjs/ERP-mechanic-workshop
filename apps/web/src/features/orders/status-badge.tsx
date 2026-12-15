import { ORDER_STATUS_LABELS, type OrderStatus } from '@erp/shared'
import { Badge } from '@/components/ui/badge'

const VARIANTS: Partial<Record<OrderStatus, 'default' | 'secondary' | 'outline' | 'destructive'>> = {
  delivered: 'outline',
  cancelled: 'destructive',
  finished: 'default',
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={VARIANTS[status] ?? 'secondary'}>{ORDER_STATUS_LABELS[status]}</Badge>
}

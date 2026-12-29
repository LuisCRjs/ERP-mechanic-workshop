import { isPartReady, type OrderPartTrack, PART_SITUATION_LABELS } from '@erp/shared'
import { PackageCheck, ShoppingCart, Truck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatPromised } from './format'

/** "En almacén", "Pedida, llega el mar 29 dic"… */
export function PartSituationText({ part, className }: { part: Pick<OrderPartTrack, 'situation' | 'promisedOn'>; className?: string }) {
  const ready = isPartReady(part.situation)
  const Icon = ready ? PackageCheck : part.situation === 'ordered' ? Truck : ShoppingCart
  return (
    <span className={cn('inline-flex items-baseline gap-1 text-xs', ready ? 'text-success' : 'text-warning', className)}>
      <Icon className="size-3.5 shrink-0 translate-y-0.5" aria-hidden />
      <span>
      {PART_SITUATION_LABELS[part.situation]}
      {part.situation === 'ordered' ? (part.promisedOn ? `, llega el ${formatPromised(part.promisedOn)}` : ', sin fecha') : ''}
      </span>
    </span>
  )
}

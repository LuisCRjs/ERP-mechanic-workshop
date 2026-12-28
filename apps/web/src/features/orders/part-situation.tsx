import { isPartReady, type OrderPartTrack, PART_SITUATION_LABELS } from '@erp/shared'
import { cn } from '@/lib/utils'
import { formatPromised } from './format'

/** "En almacén", "Pedida, llega el mar 29 dic"… */
export function PartSituationText({ part, className }: { part: Pick<OrderPartTrack, 'situation' | 'promisedOn'>; className?: string }) {
  const ready = isPartReady(part.situation)
  return (
    <span className={cn('text-xs', ready ? 'text-success' : 'text-warning', className)}>
      {PART_SITUATION_LABELS[part.situation]}
      {part.situation === 'ordered' ? (part.promisedOn ? `, llega el ${formatPromised(part.promisedOn)}` : ', sin fecha') : ''}
    </span>
  )
}

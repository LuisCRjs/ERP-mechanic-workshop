import {
  can,
  formatMoney,
  isPartReady,
  ORDER_FLOW,
  type OrderDetail,
  type OrderStatus,
  pendingKind,
  type StatusChange,
  statusChangeLabel,
  statusChanges,
  toHundredths,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, HandCoins, Send } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { itemDraftsQueryOptions, useSetQuoteSent } from './api'
import { formatDateTime } from './format'
import { orderPartsQueryOptions } from './parts-api'

/** El paso que sigue en el camino; null en entregadas y canceladas. */
const nextStatus = (status: OrderStatus): OrderStatus | null =>
  ORDER_FLOW[ORDER_FLOW.indexOf(status as (typeof ORDER_FLOW)[number]) + 1] ?? null

const count = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('#', String(n)))

/**
 * Lo que sigue con la orden, en un solo botón, y qué falta para hacerlo. En
 * celular queda fijo abajo. Los cambios de estado se confirman en `StatusDialog`.
 */
export function NextStep({
  order,
  onChange,
  onCollectAndDeliver,
}: {
  order: OrderDetail
  onChange: (change: StatusChange) => void
  onCollectAndDeliver: () => void
}) {
  const { role } = useCurrentUser()
  const setSent = useSetQuoteSent(order.id)
  const kind = pendingKind(order)
  const { data: drafts } = useQuery({
    ...itemDraftsQueryOptions(order.id),
    enabled: order.status === 'quote' || order.status === 'in_progress',
  })
  const { data: tracks } = useQuery({ ...orderPartsQueryOptions(order.id), enabled: order.status === 'in_progress' })

  const to = order.status === 'cancelled' ? null : nextStatus(order.status)
  const change = to ? statusChanges(order, role).find((c) => c.to === to && c.kind === 'forward') : undefined
  if (!change) return null

  const undecided = (drafts ?? []).filter((d) => d.dismissReason === null).length
  const missing = (tracks ?? []).filter((t) => !isPartReady(t.situation)).length
  const undecidedText = undecided ? count(undecided, 'Falta elegir 1 cosa', 'Falta elegir # cosas') : null

  async function markSent(sent: boolean) {
    try {
      await setSent.mutateAsync(sent)
      toast.success(sent ? 'Cotización marcada como enviada' : 'La cotización volvió a Por cotizar')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  if (kind === 'to_quote') {
    const blocked = undecidedText ?? (order.quote.items.length === 0 ? 'Primero agrega refacciones o mano de obra' : null)
    return (
      <Step hint={blocked} warn={!!undecidedText}>
        <Button className="max-sm:h-11" disabled={setSent.isPending || !!blocked} onClick={() => void markSent(true)}>
          <Send aria-hidden /> Ya la envié al cliente
        </Button>
      </Step>
    )
  }
  if (kind === 'awaiting_approval') {
    return (
      <Step
        hint={
          <>
            Enviada el {formatDateTime(order.quoteSentAt!)}{' '}
            <HintButton disabled={setSent.isPending} onClick={() => void markSent(false)}>
              No se ha enviado
            </HintButton>
          </>
        }
      >
        <Button className="max-sm:h-11" onClick={() => onChange(change)}>
          El cliente la autorizó <ArrowRight aria-hidden />
        </Button>
      </Step>
    )
  }
  if (kind === 'to_deliver') {
    if (toHundredths(order.balance) > 0) {
      return (
        <Step
          hint={
            can(role, 'orders.deliverWithBalance') ? (
              <HintButton onClick={() => onChange(change)}>Entregar a crédito</HintButton>
            ) : (
              `Faltan ${formatMoney(order.balance)} por cobrar`
            )
          }
        >
          <Button className="max-sm:h-11" onClick={onCollectAndDeliver}>
            <HandCoins aria-hidden /> Cobrar y entregar
          </Button>
        </Step>
      )
    }
    return (
      <Step>
        <Button className="max-sm:h-11" onClick={() => onChange(change)}>
          Entregar <ArrowRight aria-hidden />
        </Button>
      </Step>
    )
  }
  const missingText = missing ? count(missing, 'Falta que llegue 1 pieza', 'Falta que lleguen # piezas') : null
  return (
    <Step hint={undecidedText ?? missingText} warn>
      <Button className="max-sm:h-11" onClick={() => onChange(change)}>
        {statusChangeLabel(change)} <ArrowRight aria-hidden />
      </Button>
    </Step>
  )
}

function Step({ hint, warn, children }: { hint?: ReactNode; warn?: boolean; children: ReactNode }) {
  return (
    <section
      aria-label="Siguiente paso"
      className="grid shrink-0 gap-1.5 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:border-t max-sm:bg-background max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:justify-items-start lg:max-w-60 lg:justify-items-end lg:text-right"
    >
      {children}
      {hint ? <p className={`text-sm max-sm:order-first ${warn ? 'text-warning' : 'text-muted-foreground'}`}>{hint}</p> : null}
    </section>
  )
}

function HintButton(props: { disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="ml-1 rounded-sm py-0.5 text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 max-sm:py-2"
      {...props}
    />
  )
}

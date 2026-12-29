import { can, formatOrderNumber, type Order } from '@erp/shared'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { ordersKeys, useTakeOrder } from './api'

/** "Lo tomo yo": quién atiende el pendiente, para que dos personas no hagan lo mismo. */
export function TakeButton({ order, variant = 'outline' }: { order: Pick<Order, 'id' | 'number' | 'takenBy'>; variant?: 'outline' | 'ghost' }) {
  const me = useCurrentUser()
  const qc = useQueryClient()
  const mutation = useTakeOrder(order.id)
  const mine = order.takenBy?.id === me.id

  async function take(value: boolean) {
    try {
      await mutation.mutateAsync(value)
    } catch (err) {
      toast.error(readApiError(err).message)
      // Otra persona la tomó o ya cambió de estado: se muestra lo actual.
      void qc.invalidateQueries({ queryKey: ordersKeys.all })
    }
  }

  if (!order.takenBy) {
    return (
      <Button
        variant={variant}
        size="sm"
        aria-label={`Lo tomo yo, ${formatOrderNumber(order.number)}`}
        disabled={mutation.isPending}
        onClick={() => void take(true)}
      >
        Lo tomo yo
      </Button>
    )
  }
  return (
    <span className="flex items-center gap-2 text-sm">
      <span>{mine ? 'La atiendes tú' : `La atiende ${order.takenBy.name}`}</span>
      {mine || can(me.role, 'orders.releaseAny') ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Soltar ${formatOrderNumber(order.number)}`}
          disabled={mutation.isPending}
          onClick={() => void take(false)}
        >
          Soltar
        </Button>
      ) : null}
    </span>
  )
}

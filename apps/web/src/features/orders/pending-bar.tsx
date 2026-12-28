import { type OrderDetail, pendingKind } from '@erp/shared'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { readApiError } from '@/lib/api'
import { useSetQuoteSent } from './api'
import { formatDateTime } from './format'
import { TakeButton } from './take-button'

/** Arriba de la cotización: lo que escribió el mecánico y, si la orden está pendiente, quién la atiende y si ya se envió. */
export function PendingBar({ order }: { order: OrderDetail }) {
  const setSent = useSetQuoteSent(order.id)
  const pending = pendingKind(order)
  // Sin mecánico se resuelve arriba, en el encabezado de la orden.
  const kind = pending === 'unassigned' ? null : pending
  if (!order.diagnosis && !kind) return null

  async function markSent(sent: boolean) {
    try {
      await setSent.mutateAsync(sent)
      toast.success(sent ? 'Cotización marcada como enviada' : 'La cotización volvió a Por cotizar')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-4">
        {order.diagnosis ? (
          <section className="grid gap-1" aria-label="Diagnóstico del mecánico">
            <h2 className="font-semibold">Diagnóstico o revisión</h2>
            <p className="whitespace-pre-line wrap-anywhere">{order.diagnosis}</p>
            {order.mechanic ? <p className="text-sm text-muted-foreground">Mecánico: {order.mechanic.name}</p> : null}
          </section>
        ) : null}
        {kind ? (
          <div className="flex flex-wrap items-center gap-3">
            {kind === 'to_quote' ? (
              <Button
                size="sm"
                disabled={setSent.isPending || order.quote.items.length === 0}
                title={order.quote.items.length === 0 ? 'Primero agrega refacciones o mano de obra a la cotización' : undefined}
                onClick={() => void markSent(true)}
              >
                Ya la envié al cliente
              </Button>
            ) : kind === 'awaiting_approval' ? (
              <>
                <span className="text-sm">Enviada al cliente el {formatDateTime(order.quoteSentAt!)}</span>
                <Button variant="ghost" size="sm" disabled={setSent.isPending} onClick={() => void markSent(false)}>
                  No se ha enviado
                </Button>
              </>
            ) : null}
            <TakeButton order={order} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

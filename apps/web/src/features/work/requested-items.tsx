import { formatQuantity, isOrderEditable, isQuoteEditable, type WorkOrderDetail } from '@erp/shared'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { useRemoveDraft } from './api'
import { RequestItemsDialog } from './request-items-dialog'

/** Lo que se pidió (el mecánico o un paquete) y todavía no es partida, con el botón para pedir más. */
export function RequestedItems({ order }: { order: WorkOrderDetail }) {
  const me = useCurrentUser()
  const [adding, setAdding] = useState(false)
  const remove = useRemoveDraft(order.id)
  const editable = isOrderEditable(order.status) && isQuoteEditable(order.status)
  return (
    <>
      {order.drafts.length ? (
        <section className="grid gap-2" aria-label="Por confirmar">
          <h3 className="text-sm text-muted-foreground">Por confirmar</h3>
          <ul className="grid divide-y rounded-md border">
            {order.drafts.map((d) => (
              <li key={d.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                <span className="grid min-w-0 gap-1">
                  <span className="wrap-anywhere">
                    {d.description} <span className="text-muted-foreground tabular-nums">× {formatQuantity(d.quantity)}</span>
                  </span>
                  <span className="text-sm wrap-anywhere text-muted-foreground">
                    {d.dismissReason ? `No se agregó: ${d.dismissReason}` : 'El mostrador está por elegirla'}
                  </span>
                </span>
                {editable && !d.dismissReason && d.author.id === me.id ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Quitar ${d.description}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(d.id, { onError: (err) => toast.error(readApiError(err).message) })}
                  >
                    <X aria-hidden />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {editable ? (
        <Button variant="outline" className="max-sm:h-11 sm:justify-self-start" onClick={() => setAdding(true)}>
          <Plus aria-hidden /> Pedir piezas o mano de obra
        </Button>
      ) : null}
      {adding ? <RequestItemsDialog orderId={order.id} onClose={() => setAdding(false)} /> : null}
    </>
  )
}

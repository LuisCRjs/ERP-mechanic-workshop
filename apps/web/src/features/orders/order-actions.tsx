import { type OrderDetail, ORDER_FLOW, type OrderStatus, type Role, type StatusChange, statusChanges, toHundredths } from '@erp/shared'
import { type ReactNode, useEffect, useState } from 'react'
import { useCurrentUser } from '@/features/auth/session'
import { CollectDialog } from '@/features/payments/collect-dialog'
import { StatusDialog } from './status-dialog'

/** El paso que sigue en el camino; null en entregadas y canceladas. */
const nextStatus = (status: OrderStatus): OrderStatus | null =>
  status === 'cancelled' ? null : (ORDER_FLOW[ORDER_FLOW.indexOf(status) + 1] ?? null)

/** El cambio al paso que sigue, si `role` puede hacerlo. */
export function nextChange(order: Pick<OrderDetail, 'status' | 'statusBeforeCancel'>, role: Role): StatusChange | undefined {
  const to = nextStatus(order.status)
  return to ? statusChanges(order, role).find((c) => c.to === to && c.kind === 'forward') : undefined
}

/**
 * Mover y cobrar una orden, con sus diálogos. Lo usan el encabezado de la orden
 * e Inicio: cobrar y entregar es siempre el mismo camino.
 */
export function useOrderActions(order: OrderDetail) {
  const { role } = useCurrentUser()
  const [change, setChange] = useState<StatusChange | null>(null)
  const [collecting, setCollecting] = useState(false)
  // "Cobrar y entregar": al quedar pagada se abre la confirmación de entrega.
  const [delivering, setDelivering] = useState<'collecting' | 'paid' | null>(null)

  const deliver = statusChanges(order, role).find((c) => c.to === 'delivered' && c.kind === 'forward')
  const paid = toHundredths(order.balance) <= 0

  // El saldo de la orden se vuelve a consultar después del cobro: se espera a que llegue.
  useEffect(() => {
    if (delivering !== 'paid' || !paid) return
    setDelivering(null)
    if (deliver) setChange(deliver)
  }, [delivering, paid, deliver])

  function collectAndDeliver() {
    setChange(null)
    setDelivering('collecting')
    setCollecting(true)
  }

  /** Abre el paso que sigue; si toca entregar y debe, primero se cobra. */
  function advance() {
    const next = nextChange(order, role)
    if (next?.to === 'delivered' && !paid) collectAndDeliver()
    else if (next) setChange(next)
  }

  const dialogs: ReactNode = (
    <>
      <StatusDialog order={order} change={change} onClose={() => setChange(null)} onCollect={collectAndDeliver} />
      <CollectDialog
        order={order}
        summary={order}
        kind={collecting ? 'payment' : null}
        onCollected={(balance) => setDelivering((d) => (d && toHundredths(balance) <= 0 ? 'paid' : null))}
        onClose={() => {
          setCollecting(false)
          setDelivering((d) => (d === 'collecting' ? null : d))
        }}
      />
    </>
  )

  return { changeStatus: setChange, collect: () => setCollecting(true), collectAndDeliver, advance, dialogs }
}

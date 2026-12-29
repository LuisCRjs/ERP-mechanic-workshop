import { createFileRoute } from '@tanstack/react-router'
import { useCurrentUser } from '@/features/auth/session'
import { PendingParts } from '@/features/orders/pending-parts'
import { DraftOrders } from '@/features/orders/item-drafts'
import { FloorOrders } from '@/features/orders/work-tracking'
import { PendingOrders } from '@/features/orders/pending-orders'

export const Route = createFileRoute('/_app/')({
  component: Inicio,
})

function Inicio() {
  const user = useCurrentUser()
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">Hola, {user.name}</h1>
      <PendingOrders />
      <DraftOrders />
      <FloorOrders />
      <PendingParts />
    </div>
  )
}

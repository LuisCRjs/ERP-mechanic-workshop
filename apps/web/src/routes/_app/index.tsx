import { createFileRoute } from '@tanstack/react-router'
import { useCurrentUser } from '@/features/auth/session'
import { HealthCard } from '@/features/health/health-card'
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
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hola, {user.name}</h1>
      </div>
      <PendingOrders />
      <DraftOrders />
      <FloorOrders />
      <PendingParts />
      <HealthCard />
    </div>
  )
}

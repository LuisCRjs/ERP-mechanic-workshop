import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { orderQueryOptions } from '@/features/orders/api'
import { OrderDetailPage } from '@/features/orders/order-detail-page'
import { ORDER_TABS } from '@/features/orders/order-tabs'
import { requirePermission } from '@/features/auth/route-guard'
import { workshopQueryOptions } from '@/features/workshop/api'

export const Route = createFileRoute('/_app/orders/$orderId/')({
  // La pestaña va en la dirección: se conserva al recargar y se puede compartir.
  validateSearch: z.object({ tab: z.enum(ORDER_TABS).optional().catch(undefined) }),
  beforeLoad: ({ context }) => requirePermission(context.user, 'orders.use'),
  loader: ({ context, params }) => {
    // Los datos del taller dan la tarifa por hora que se propone en las partidas.
    void context.queryClient.prefetchQuery(workshopQueryOptions)
    return context.queryClient.ensureQueryData(orderQueryOptions(params.orderId))
  },
  component: OrderDetail,
  errorComponent: () => <p className="text-destructive">No se encontró la orden.</p>,
})

function OrderDetail() {
  const { orderId } = Route.useParams()
  const { data } = useSuspenseQuery(orderQueryOptions(orderId))
  const { tab = 'quote' } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <OrderDetailPage
      order={data}
      tab={tab}
      onTab={(t) => void navigate({ search: { tab: t === 'quote' ? undefined : t }, replace: true, resetScroll: false })}
    />
  )
}

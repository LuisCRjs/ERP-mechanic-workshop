import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { orderQueryOptions } from '@/features/orders/api'
import { OrderDetailPage } from '@/features/orders/order-detail-page'
import { requirePermission } from '@/features/auth/route-guard'
import { workshopQueryOptions } from '@/features/workshop/api'

export const Route = createFileRoute('/_app/orders/$orderId/')({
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
  return <OrderDetailPage order={data} />
}

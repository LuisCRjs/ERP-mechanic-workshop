import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { orderQueryOptions } from '@/features/orders/api'
import { OrderDetailPage } from '@/features/orders/order-detail-page'
import { requireOrdersAccess } from '@/features/orders/route-guard'

export const Route = createFileRoute('/_app/orders/$orderId/')({
  beforeLoad: ({ context }) => requireOrdersAccess(context.user),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(orderQueryOptions(params.orderId)),
  component: OrderDetail,
  errorComponent: () => <p className="text-destructive">No se encontró la orden.</p>,
})

function OrderDetail() {
  const { orderId } = Route.useParams()
  const { data } = useSuspenseQuery(orderQueryOptions(orderId))
  return <OrderDetailPage order={data} />
}

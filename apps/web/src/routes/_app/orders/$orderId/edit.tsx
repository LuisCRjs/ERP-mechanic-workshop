import { isOrderEditable } from '@erp/shared'
import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { orderQueryOptions } from '@/features/orders/api'
import { OrderEditPage } from '@/features/orders/order-edit-page'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/orders/$orderId/edit')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'orders.use'),
  loader: async ({ context, params }) => {
    const order = await context.queryClient.ensureQueryData(orderQueryOptions(params.orderId))
    // Una orden cerrada ya no se edita: se regresa a su detalle.
    if (!isOrderEditable(order.status)) throw redirect({ to: '/orders/$orderId', params })
  },
  component: OrderEdit,
  errorComponent: () => <p className="text-destructive">No se encontró la orden.</p>,
})

function OrderEdit() {
  const { orderId } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data } = useSuspenseQuery(orderQueryOptions(orderId))
  const toDetail = () => navigate({ to: '/orders/$orderId', params: { orderId } })
  return <OrderEditPage order={data} onSaved={toDetail} onCancel={toDetail} />
}

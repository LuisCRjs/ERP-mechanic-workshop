import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { requireWorkAccess } from '@/features/orders/route-guard'
import { workOrderQueryOptions } from '@/features/work/api'
import { WorkOrderPage } from '@/features/work/work-order-page'

export const Route = createFileRoute('/_app/work/$orderId')({
  beforeLoad: ({ context }) => requireWorkAccess(context.user),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(workOrderQueryOptions(params.orderId)),
  component: WorkOrder,
  errorComponent: () => <p className="text-destructive">No se encontró la orden o ya no la tienes asignada.</p>,
})

function WorkOrder() {
  const { orderId } = Route.useParams()
  const { data } = useSuspenseQuery(workOrderQueryOptions(orderId))
  return <WorkOrderPage key={data.id} order={data} />
}

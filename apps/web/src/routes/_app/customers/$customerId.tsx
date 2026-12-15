import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { CustomerDetailPage } from '@/features/customers/customer-detail-page'
import { customerQueryOptions } from '@/features/customers/api'
import { vehiclesQueryOptions } from '@/features/vehicles/api'

export const Route = createFileRoute('/_app/customers/$customerId')({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(customerQueryOptions(params.customerId)),
      context.queryClient.ensureQueryData(vehiclesQueryOptions({ customerId: params.customerId })),
    ]),
  component: CustomerDetail,
  errorComponent: () => <p className="text-destructive">No se encontró el cliente.</p>,
})

function CustomerDetail() {
  const { customerId } = Route.useParams()
  const { data } = useSuspenseQuery(customerQueryOptions(customerId))
  return <CustomerDetailPage customer={data} />
}

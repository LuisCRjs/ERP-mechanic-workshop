import { searchOrdersSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { ordersQueryOptions } from '@/features/orders/api'
import { OrdersPage } from '@/features/orders/orders-page'
import { requireOrdersAccess } from '@/features/orders/route-guard'

/** Los filtros por vehículo o cliente viven en sus fichas, no en esta URL. */
const searchSchema = searchOrdersSchema.omit({ vehicleId: true, customerId: true })

export const Route = createFileRoute('/_app/orders/')({
  beforeLoad: ({ context }) => requireOrdersAccess(context.user),
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(ordersQueryOptions(deps)),
  component: Orders,
})

function Orders() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback(
    (search: typeof filters) => navigate({ search, replace: true }),
    [navigate],
  )
  return <OrdersPage filters={filters} onSearch={onSearch} />
}

import { searchCustomersSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { customersQueryOptions } from '@/features/customers/api'
import { CustomersPage } from '@/features/customers/customers-page'

export const Route = createFileRoute('/_app/customers/')({
  validateSearch: searchCustomersSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(customersQueryOptions(deps)),
  component: Customers,
})

function Customers() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback(
    (search: typeof filters) => navigate({ search, replace: true }),
    [navigate],
  )
  return <CustomersPage filters={filters} onSearch={onSearch} />
}

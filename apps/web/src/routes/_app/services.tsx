import { searchServicesSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { servicesQueryOptions } from '@/features/services/api'
import { ServicesPage } from '@/features/services/services-page'

export const Route = createFileRoute('/_app/services')({
  validateSearch: searchServicesSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(servicesQueryOptions(deps)),
  component: Services,
})

function Services() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback((search: typeof filters) => navigate({ search, replace: true }), [navigate])
  return <ServicesPage filters={filters} onSearch={onSearch} />
}

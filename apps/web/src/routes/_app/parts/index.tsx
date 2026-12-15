import { searchPartsSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { partsQueryOptions } from '@/features/inventory/api'
import { PartsPage } from '@/features/inventory/parts-page'

export const Route = createFileRoute('/_app/parts/')({
  validateSearch: searchPartsSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(partsQueryOptions(deps)),
  component: Parts,
})

function Parts() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback((search: typeof filters) => navigate({ search, replace: true }), [navigate])
  return <PartsPage filters={filters} onSearch={onSearch} />
}

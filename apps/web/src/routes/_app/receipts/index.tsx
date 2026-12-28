import { searchReceiptsSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { receiptsQueryOptions } from '@/features/inventory/api'
import { requirePermission } from '@/features/auth/route-guard'
import { ReceiptsPage } from '@/features/inventory/receipts-page'

export const Route = createFileRoute('/_app/receipts/')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'inventory.edit', '/parts'),
  validateSearch: searchReceiptsSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(receiptsQueryOptions(deps)),
  component: Receipts,
})

function Receipts() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback((search: typeof filters) => navigate({ search, replace: true }), [navigate])
  return <ReceiptsPage filters={filters} onSearch={onSearch} />
}

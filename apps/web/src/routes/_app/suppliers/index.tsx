import { searchSuppliersSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { suppliersQueryOptions } from '@/features/suppliers/api'
import { requirePermission } from '@/features/auth/route-guard'
import { SuppliersPage } from '@/features/suppliers/suppliers-page'

export const Route = createFileRoute('/_app/suppliers/')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'suppliers.use'),
  validateSearch: searchSuppliersSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(suppliersQueryOptions(deps)),
  component: Suppliers,
})

function Suppliers() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback((search: typeof filters) => navigate({ search, replace: true }), [navigate])
  return <SuppliersPage filters={filters} onSearch={onSearch} />
}

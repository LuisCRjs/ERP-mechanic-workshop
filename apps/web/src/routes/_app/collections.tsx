import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { z } from 'zod'
import { collectionsQueryOptions } from '@/features/payments/api'
import { type CollectionsFilters, CollectionsPage } from '@/features/payments/collections-page'
import { requirePermission } from '@/features/auth/route-guard'

/** Sin fechas = hoy. Una fecha inválida en la URL se ignora. */
const searchSchema = z.object({
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
})

export const Route = createFileRoute('/_app/collections')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'payments.collect'),
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(collectionsQueryOptions(deps)),
  component: Collections,
})

function Collections() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback((search: CollectionsFilters) => navigate({ search, replace: true }), [navigate])
  return <CollectionsPage filters={filters} onSearch={onSearch} />
}

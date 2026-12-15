import { searchVehiclesSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { vehiclesQueryOptions } from '@/features/vehicles/api'
import { VehiclesPage } from '@/features/vehicles/vehicles-page'

/** El filtro por cliente vive en la ficha del cliente, no en esta URL. */
const searchSchema = searchVehiclesSchema.omit({ customerId: true })

export const Route = createFileRoute('/_app/vehicles')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(vehiclesQueryOptions(deps)),
  component: Vehicles,
})

function Vehicles() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onSearch = useCallback(
    (search: typeof filters) => navigate({ search, replace: true }),
    [navigate],
  )
  return <VehiclesPage filters={filters} onSearch={onSearch} />
}

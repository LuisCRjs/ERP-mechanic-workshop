import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { LookupPage } from '@/features/inventory/lookup-page'
import { vehicleQueryOptions } from '@/features/vehicles/api'

export const Route = createFileRoute('/_app/lookup')({
  // Con vehículo (desde el buscador) se ven sus refacciones de una vez.
  validateSearch: z.object({ vehicleId: z.uuid().optional().catch(undefined) }),
  loaderDeps: ({ search }) => search,
  // Si el vehículo no existe, simplemente se empieza sin vehículo elegido.
  loader: ({ context, deps }) =>
    deps.vehicleId ? context.queryClient.ensureQueryData(vehicleQueryOptions(deps.vehicleId)).catch(() => null) : null,
  component: Lookup,
})

function Lookup() {
  const vehicle = Route.useLoaderData()
  return <LookupPage key={vehicle?.id ?? 'none'} vehicle={vehicle} />
}

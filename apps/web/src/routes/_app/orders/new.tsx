import { createFileRoute, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { requirePermission } from '@/features/auth/route-guard'
import { OrderNewPage } from '@/features/orders/order-new-page'
import { vehicleQueryOptions } from '@/features/vehicles/api'

const searchSchema = z.object({
  /** Vehículo preseleccionado (desde la lista de vehículos o la ficha del cliente). */
  vehicleId: z.uuid().optional().catch(undefined),
})

export const Route = createFileRoute('/_app/orders/new')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'orders.use'),
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  // Si el vehículo no existe, simplemente se empieza sin vehículo elegido.
  loader: ({ context, deps }) =>
    deps.vehicleId
      ? context.queryClient.ensureQueryData(vehicleQueryOptions(deps.vehicleId)).catch(() => null)
      : null,
  component: NewOrder,
})

function NewOrder() {
  const vehicle = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const router = useRouter()
  return (
    <OrderNewPage
      // Si cambia el vehículo de la URL, el formulario empieza de nuevo.
      key={vehicle?.id ?? 'none'}
      initialVehicle={vehicle ?? undefined}
      onCreated={(o) => navigate({ to: '/orders/$orderId', params: { orderId: o.id }, replace: true })}
      onCancel={() => (router.history.canGoBack() ? router.history.back() : navigate({ to: '/orders' }))}
    />
  )
}

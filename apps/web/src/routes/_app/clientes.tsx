import { buscarClientesSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { clientesQueryOptions } from '@/features/clientes/api'
import { ClientesPage } from '@/features/clientes/clientes-page'

export const Route = createFileRoute('/_app/clientes')({
  validateSearch: buscarClientesSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(clientesQueryOptions(deps)),
  component: Clientes,
})

function Clientes() {
  const busqueda = Route.useSearch()
  const navigate = Route.useNavigate()
  const onBuscar = useCallback(
    (search: typeof busqueda) => navigate({ search, replace: true }),
    [navigate],
  )
  return <ClientesPage busqueda={busqueda} onBuscar={onBuscar} />
}

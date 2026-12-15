import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { partQueryOptions } from '@/features/inventory/api'
import { PartForm } from '@/features/inventory/part-form'
import { canEditInventory } from '@/features/inventory/permissions'

export const Route = createFileRoute('/_app/parts/$partId/edit')({
  beforeLoad: ({ context, params }) => {
    if (!canEditInventory(context.user.role)) throw redirect({ to: '/parts/$partId', params })
  },
  loader: ({ context, params }) => context.queryClient.ensureQueryData(partQueryOptions(params.partId)),
  component: EditPart,
  errorComponent: () => <p className="text-destructive">No se encontró la refacción.</p>,
})

function EditPart() {
  const { partId } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data } = useSuspenseQuery(partQueryOptions(partId))
  const toDetail = () => navigate({ to: '/parts/$partId', params: { partId } })
  return (
    <div className="grid max-w-4xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Editar {data.code}</h1>
      <PartForm part={data} onSaved={toDetail} onCancel={toDetail} />
    </div>
  )
}

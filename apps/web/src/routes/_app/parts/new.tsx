import { createFileRoute, redirect } from '@tanstack/react-router'
import { PartForm } from '@/features/inventory/part-form'
import { canEditInventory } from '@/features/inventory/permissions'

export const Route = createFileRoute('/_app/parts/new')({
  beforeLoad: ({ context }) => {
    if (!canEditInventory(context.user.role)) throw redirect({ to: '/parts' })
  },
  component: NewPart,
})

function NewPart() {
  const navigate = Route.useNavigate()
  return (
    <div className="grid max-w-4xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Nueva refacción</h1>
      <PartForm
        onSaved={(p) => navigate({ to: '/parts/$partId', params: { partId: p.id } })}
        onCancel={() => navigate({ to: '/parts' })}
      />
    </div>
  )
}

import { can } from '@erp/shared'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { PartForm } from '@/features/inventory/part-form'

export const Route = createFileRoute('/_app/parts/new')({
  beforeLoad: ({ context }) => {
    if (!can(context.user.role, 'inventory.edit')) throw redirect({ to: '/parts' })
  },
  component: NewPart,
})

function NewPart() {
  const navigate = Route.useNavigate()
  return (
    <PartForm
      onSaved={(p) => navigate({ to: '/parts/$partId', params: { partId: p.id } })}
      onCancel={() => navigate({ to: '/parts' })}
    />
  )
}

import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { requirePermission } from '@/features/auth/route-guard'
import { workshopQueryOptions } from '@/features/workshop/api'
import { WorkshopPage } from '@/features/workshop/workshop-page'
import { WORKSHOP_TABS } from '@/features/workshop/workshop-tabs'

export const Route = createFileRoute('/_app/workshop')({
  // La pestaña va en la dirección, igual que en la orden.
  validateSearch: z.object({ tab: z.enum(WORKSHOP_TABS).optional().catch(undefined) }),
  beforeLoad: ({ context }) => requirePermission(context.user, 'workshop.manage'),
  loader: ({ context }) => context.queryClient.ensureQueryData(workshopQueryOptions),
  component: Workshop,
})

function Workshop() {
  const { data } = useSuspenseQuery(workshopQueryOptions)
  const { tab = 'details' } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <WorkshopPage
      workshop={data}
      tab={tab}
      onTab={(t) => void navigate({ search: { tab: t === 'details' ? undefined : t }, replace: true, resetScroll: false })}
    />
  )
}

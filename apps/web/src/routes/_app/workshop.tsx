import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@/features/auth/route-guard'
import { workshopQueryOptions } from '@/features/workshop/api'
import { WorkshopPage } from '@/features/workshop/workshop-page'

export const Route = createFileRoute('/_app/workshop')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'workshop.manage'),
  loader: ({ context }) => context.queryClient.ensureQueryData(workshopQueryOptions),
  component: Workshop,
})

function Workshop() {
  const { data } = useSuspenseQuery(workshopQueryOptions)
  return <WorkshopPage workshop={data} />
}

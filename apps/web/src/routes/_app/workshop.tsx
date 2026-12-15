import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { workshopQueryOptions } from '@/features/workshop/api'
import { WorkshopPage } from '@/features/workshop/workshop-page'

export const Route = createFileRoute('/_app/workshop')({
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'admin') throw redirect({ to: '/' })
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(workshopQueryOptions),
  component: Workshop,
})

function Workshop() {
  const { data } = useSuspenseQuery(workshopQueryOptions)
  return <WorkshopPage workshop={data} />
}

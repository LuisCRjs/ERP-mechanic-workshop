import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { requireWorkAccess } from '@/features/orders/route-guard'
import { workQueryOptions } from '@/features/work/api'
import { WorkPage } from '@/features/work/work-page'

export const Route = createFileRoute('/_app/work/')({
  beforeLoad: ({ context }) => requireWorkAccess(context.user),
  loader: ({ context }) => context.queryClient.ensureQueryData(workQueryOptions),
  component: Work,
})

function Work() {
  const { data } = useSuspenseQuery(workQueryOptions)
  return <WorkPage orders={data} />
}

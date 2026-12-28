import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@/features/auth/route-guard'
import { workQueryOptions } from '@/features/work/api'
import { WorkPage } from '@/features/work/work-page'

export const Route = createFileRoute('/_app/work/')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'work.use'),
  loader: ({ context }) => context.queryClient.ensureQueryData(workQueryOptions),
  component: Work,
})

function Work() {
  const { data } = useSuspenseQuery(workQueryOptions)
  return <WorkPage orders={data} />
}

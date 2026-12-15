import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { partQueryOptions } from '@/features/inventory/api'
import { PartDetailPage } from '@/features/inventory/part-detail-page'

export const Route = createFileRoute('/_app/parts/$partId/')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(partQueryOptions(params.partId)),
  component: PartDetail,
  errorComponent: () => <p className="text-destructive">No se encontró la refacción.</p>,
})

function PartDetail() {
  const { partId } = Route.useParams()
  const { data } = useSuspenseQuery(partQueryOptions(partId))
  return <PartDetailPage part={data} />
}

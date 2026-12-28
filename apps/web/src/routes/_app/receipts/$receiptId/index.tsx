import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { receiptQueryOptions } from '@/features/inventory/api'
import { ReceiptDetailPage } from '@/features/inventory/receipt-detail-page'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/receipts/$receiptId/')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'inventory.edit', '/parts'),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(receiptQueryOptions(params.receiptId)),
  component: ReceiptDetail,
  errorComponent: () => <p className="text-destructive">No se encontró la entrada.</p>,
})

function ReceiptDetail() {
  const { receiptId } = Route.useParams()
  const { data } = useSuspenseQuery(receiptQueryOptions(receiptId))
  return <ReceiptDetailPage receipt={data} />
}

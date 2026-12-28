import { formatReceiptNumber } from '@erp/shared'
import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { receiptQueryOptions } from '@/features/inventory/api'
import { ReceiptForm } from '@/features/inventory/receipt-form'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/receipts/$receiptId/edit')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'inventory.edit', '/parts'),
  loader: async ({ context, params }) => {
    const receipt = await context.queryClient.ensureQueryData(receiptQueryOptions(params.receiptId))
    // Solo los borradores se editan.
    if (receipt.status !== 'draft') throw redirect({ to: '/receipts/$receiptId', params })
  },
  component: EditReceipt,
  errorComponent: () => <p className="text-destructive">No se encontró la entrada.</p>,
})

function EditReceipt() {
  const { receiptId } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data } = useSuspenseQuery(receiptQueryOptions(receiptId))
  const toDetail = () => navigate({ to: '/receipts/$receiptId', params: { receiptId } })
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Editar entrada {formatReceiptNumber(data.number)}</h1>
      <ReceiptForm receipt={data} onSaved={toDetail} onCancel={toDetail} />
    </div>
  )
}

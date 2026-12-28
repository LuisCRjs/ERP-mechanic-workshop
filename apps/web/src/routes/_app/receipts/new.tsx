import { createFileRoute } from '@tanstack/react-router'
import { ReceiptForm } from '@/features/inventory/receipt-form'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/receipts/new')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'inventory.edit', '/parts'),
  component: NewReceipt,
})

function NewReceipt() {
  const navigate = Route.useNavigate()
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Nueva entrada</h1>
      <ReceiptForm
        onSaved={(r) => navigate({ to: '/receipts/$receiptId', params: { receiptId: r.id } })}
        onCancel={() => navigate({ to: '/receipts' })}
      />
    </div>
  )
}

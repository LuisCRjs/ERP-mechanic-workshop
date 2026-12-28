import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { z } from 'zod'
import { CreditNoteForm } from '@/features/suppliers/credit-note-form'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/credit-notes/new')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'suppliers.pay'),
  validateSearch: z.object({ supplierId: z.uuid().optional().catch(undefined) }),
  component: NewCreditNote,
})

function NewCreditNote() {
  const navigate = Route.useNavigate()
  const { supplierId } = Route.useSearch()
  // La entrada o el gasto pueden mandar aquí la nota que se cargó por error como factura.
  const fromInvoice = useRouterState({ select: (s) => s.location.state.creditNoteFromInvoice })
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Nueva nota de crédito</h1>
      <CreditNoteForm
        fromInvoice={fromInvoice}
        supplierId={supplierId}
        onSaved={(n) => navigate({ to: '/credit-notes/$creditNoteId', params: { creditNoteId: n.id } })}
        onCancel={() => navigate({ to: '/credit-notes' })}
      />
    </div>
  )
}

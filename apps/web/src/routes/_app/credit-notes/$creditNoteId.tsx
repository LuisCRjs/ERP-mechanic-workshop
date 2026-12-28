import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { creditNoteQueryOptions } from '@/features/suppliers/api'
import { CreditNoteDetailPage } from '@/features/suppliers/credit-note-detail-page'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/credit-notes/$creditNoteId')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'suppliers.pay'),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(creditNoteQueryOptions(params.creditNoteId)),
  component: CreditNoteDetail,
  errorComponent: () => <p className="text-destructive">No se encontró la nota de crédito.</p>,
})

function CreditNoteDetail() {
  const { creditNoteId } = Route.useParams()
  const { data } = useSuspenseQuery(creditNoteQueryOptions(creditNoteId))
  return <CreditNoteDetailPage note={data} />
}

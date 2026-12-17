import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { creditNoteQueryOptions } from '@/features/suppliers/api'
import { CreditNoteDetailPage } from '@/features/suppliers/credit-note-detail-page'
import { requirePayer } from '@/features/suppliers/route-guard'

export const Route = createFileRoute('/_app/credit-notes/$creditNoteId')({
  beforeLoad: ({ context }) => requirePayer(context.user),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(creditNoteQueryOptions(params.creditNoteId)),
  component: CreditNoteDetail,
  errorComponent: () => <p className="text-destructive">No se encontró la nota de crédito.</p>,
})

function CreditNoteDetail() {
  const { creditNoteId } = Route.useParams()
  const { data } = useSuspenseQuery(creditNoteQueryOptions(creditNoteId))
  return <CreditNoteDetailPage note={data} />
}

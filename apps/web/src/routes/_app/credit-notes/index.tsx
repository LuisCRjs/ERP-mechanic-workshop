import { searchCreditNotesSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { creditNotesQueryOptions } from '@/features/suppliers/api'
import { CreditNotesPage } from '@/features/suppliers/credit-notes-page'
import { requirePayer } from '@/features/suppliers/route-guard'

export const Route = createFileRoute('/_app/credit-notes/')({
  beforeLoad: ({ context }) => requirePayer(context.user),
  validateSearch: searchCreditNotesSchema.pick({ open: true }),
  loaderDeps: ({ search }) => ({ open: search.open || undefined }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(creditNotesQueryOptions(deps)),
  component: CreditNotes,
})

function CreditNotes() {
  const { open } = Route.useSearch()
  const navigate = Route.useNavigate()
  return <CreditNotesPage open={!!open} onOpenChange={(o) => navigate({ search: { open: o || undefined }, replace: true })} />
}

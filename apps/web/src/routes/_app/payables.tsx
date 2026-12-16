import { createFileRoute } from '@tanstack/react-router'
import { payablesQueryOptions } from '@/features/suppliers/api'
import { PayablesPage } from '@/features/suppliers/payables-page'
import { requirePayer } from '@/features/suppliers/route-guard'

export const Route = createFileRoute('/_app/payables')({
  beforeLoad: ({ context }) => requirePayer(context.user),
  loader: ({ context }) => context.queryClient.ensureQueryData(payablesQueryOptions({})),
  component: PayablesPage,
})

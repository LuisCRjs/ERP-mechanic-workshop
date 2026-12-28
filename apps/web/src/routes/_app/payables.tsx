import { createFileRoute } from '@tanstack/react-router'
import { payablesQueryOptions } from '@/features/suppliers/api'
import { PayablesPage } from '@/features/suppliers/payables-page'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/payables')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'suppliers.pay'),
  loader: ({ context }) => context.queryClient.ensureQueryData(payablesQueryOptions({})),
  component: PayablesPage,
})

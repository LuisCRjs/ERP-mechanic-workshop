import { createFileRoute } from '@tanstack/react-router'
import { receivablesQueryOptions } from '@/features/payments/api'
import { ReceivablesPage } from '@/features/payments/receivables-page'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/receivables')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'payments.collect'),
  loader: ({ context }) => context.queryClient.ensureQueryData(receivablesQueryOptions()),
  component: ReceivablesPage,
})

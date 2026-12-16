import { createFileRoute } from '@tanstack/react-router'
import { receivablesQueryOptions } from '@/features/payments/api'
import { ReceivablesPage } from '@/features/payments/receivables-page'
import { requireCollector } from '@/features/payments/route-guard'

export const Route = createFileRoute('/_app/receivables')({
  beforeLoad: ({ context }) => requireCollector(context.user),
  loader: ({ context }) => context.queryClient.ensureQueryData(receivablesQueryOptions()),
  component: ReceivablesPage,
})

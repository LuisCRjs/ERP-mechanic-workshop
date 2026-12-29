import { searchInvoicesSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { z } from 'zod'
import { requirePermission } from '@/features/auth/route-guard'
import { invoicesQueryOptions } from '@/features/invoices/api'
import { INVOICE_VIEWS } from '@/features/invoices/invoice-views'
import { InvoicesPage } from '@/features/invoices/invoices-page'
import { currentMonth } from '@/lib/dates'

export const Route = createFileRoute('/_app/invoices')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'invoices.issue'),
  validateSearch: searchInvoicesSchema.extend({ view: z.enum(INVOICE_VIEWS).optional().catch(undefined) }),
  // Sin mes en la URL se ven las del mes actual.
  loaderDeps: ({ search: { view: _, ...search } }) => ({ ...search, month: search.month ?? currentMonth() }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(invoicesQueryOptions(deps)),
  component: Invoices,
})

function Invoices() {
  const search = Route.useSearch()
  const filters = { ...search, month: search.month ?? currentMonth() }
  const navigate = Route.useNavigate()
  const onSearch = useCallback((s: typeof search) => navigate({ search: s, replace: true }), [navigate])
  return <InvoicesPage filters={filters} onSearch={onSearch} />
}

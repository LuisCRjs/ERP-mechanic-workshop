import { searchExpensesSchema } from '@erp/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { expensesQueryOptions } from '@/features/expenses/api'
import { ExpensesPage } from '@/features/expenses/expenses-page'
import { currentMonth } from '@/lib/dates'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/expenses/')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'expenses.use'),
  validateSearch: searchExpensesSchema,
  // Sin mes en la URL se ven los del mes actual.
  loaderDeps: ({ search }) => ({ ...search, month: search.month ?? currentMonth() }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(expensesQueryOptions(deps)),
  component: Expenses,
})

function Expenses() {
  const search = Route.useSearch()
  const filters = { ...search, month: search.month ?? currentMonth() }
  const navigate = Route.useNavigate()
  const onSearch = useCallback((s: typeof search) => navigate({ search: s, replace: true }), [navigate])
  return <ExpensesPage filters={filters} onSearch={onSearch} />
}

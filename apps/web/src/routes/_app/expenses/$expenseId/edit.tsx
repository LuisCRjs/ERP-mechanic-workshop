import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { formatExpenseNumber } from '@erp/shared'
import { expenseQueryOptions } from '@/features/expenses/api'
import { ExpenseForm } from '@/features/expenses/expense-form'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/expenses/$expenseId/edit')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'expenses.use'),
  loader: async ({ context, params }) => {
    const expense = await context.queryClient.ensureQueryData(expenseQueryOptions(params.expenseId))
    if (expense.cancelled) throw redirect({ to: '/expenses/$expenseId', params })
  },
  component: EditExpense,
})

function EditExpense() {
  const { expenseId } = Route.useParams()
  const { data } = useSuspenseQuery(expenseQueryOptions(expenseId))
  const navigate = Route.useNavigate()
  const back = () => navigate({ to: '/expenses/$expenseId', params: { expenseId } })
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Editar gasto {formatExpenseNumber(data.number)}</h1>
      <ExpenseForm expense={data} onSaved={back} onCancel={back} />
    </div>
  )
}

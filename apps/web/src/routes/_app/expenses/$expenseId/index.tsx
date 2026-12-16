import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { expenseQueryOptions } from '@/features/expenses/api'
import { ExpenseDetailPage } from '@/features/expenses/expense-detail-page'
import { requireExpenseUser } from '@/features/expenses/route-guard'

export const Route = createFileRoute('/_app/expenses/$expenseId/')({
  beforeLoad: ({ context }) => requireExpenseUser(context.user),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(expenseQueryOptions(params.expenseId)),
  component: ExpenseDetail,
  errorComponent: () => <p className="text-destructive">No se encontró el gasto.</p>,
})

function ExpenseDetail() {
  const { expenseId } = Route.useParams()
  const { data } = useSuspenseQuery(expenseQueryOptions(expenseId))
  return <ExpenseDetailPage expense={data} />
}

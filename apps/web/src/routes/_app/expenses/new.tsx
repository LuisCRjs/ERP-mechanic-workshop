import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { ExpenseForm } from '@/features/expenses/expense-form'
import { requirePermission } from '@/features/auth/route-guard'

export const Route = createFileRoute('/_app/expenses/new')({
  beforeLoad: ({ context }) => requirePermission(context.user, 'expenses.use'),
  component: NewExpense,
})

function NewExpense() {
  const navigate = Route.useNavigate()
  // La entrada puede mandar aquí los conceptos de la factura que son gasto.
  const fromInvoice = useRouterState({ select: (s) => s.location.state.expenseFromInvoice })
  return (
    <ExpenseForm
      fromInvoice={fromInvoice}
      onSaved={(e) => navigate({ to: '/expenses/$expenseId', params: { expenseId: e.id } })}
      onCancel={() => navigate({ to: '/expenses' })}
    />
  )
}

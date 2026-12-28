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
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Nuevo gasto</h1>
      <ExpenseForm
        fromInvoice={fromInvoice}
        onSaved={(e) => navigate({ to: '/expenses/$expenseId', params: { expenseId: e.id } })}
        onCancel={() => navigate({ to: '/expenses' })}
      />
    </div>
  )
}

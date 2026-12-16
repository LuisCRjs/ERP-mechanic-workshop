import { canUseExpenses } from '@erp/shared'
import { redirect } from '@tanstack/react-router'
import type { SessionUser } from '@/features/auth/session'

/** Gastos: mostrador (admin, recepción, caja). */
export function requireExpenseUser(user: SessionUser) {
  if (!canUseExpenses(user.role)) throw redirect({ to: '/' })
}

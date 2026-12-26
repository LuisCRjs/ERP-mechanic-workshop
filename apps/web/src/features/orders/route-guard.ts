import { redirect } from '@tanstack/react-router'
import type { SessionUser } from '@/features/auth/session'
import { canUseOrders, WORK_ROLES } from './permissions'

/** Quien no tiene acceso a órdenes (el mecánico) vuelve al inicio. */
export function requireOrdersAccess(user: SessionUser) {
  if (!canUseOrders(user.role)) throw redirect({ to: '/' })
}

/** La vista de trabajo es solo del mecánico. */
export function requireWorkAccess(user: SessionUser) {
  if (!WORK_ROLES.includes(user.role)) throw redirect({ to: '/' })
}

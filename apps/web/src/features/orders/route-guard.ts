import { redirect } from '@tanstack/react-router'
import type { SessionUser } from '@/features/auth/session'
import { canUseOrders } from './permissions'

/** Quien no tiene acceso a órdenes (el mecánico) vuelve al inicio. */
export function requireOrdersAccess(user: SessionUser) {
  if (!canUseOrders(user.role)) throw redirect({ to: '/' })
}

import { canCollect } from '@erp/shared'
import { redirect } from '@tanstack/react-router'
import type { SessionUser } from '@/features/auth/session'

/** Cobros y cuentas por cobrar: mostrador (admin, recepción, caja). */
export function requireCollector(user: SessionUser) {
  if (!canCollect(user.role)) throw redirect({ to: '/' })
}

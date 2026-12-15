import { redirect } from '@tanstack/react-router'
import type { SessionUser } from '@/features/auth/session'
import { canEditInventory } from './permissions'

/** Entradas: solo mostrador (admin, recepción, caja). */
export function requireInventoryEditor(user: SessionUser) {
  if (!canEditInventory(user.role)) throw redirect({ to: '/parts' })
}

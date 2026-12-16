import { canPaySuppliers, canUseSuppliers } from '@erp/shared'
import { redirect } from '@tanstack/react-router'
import type { SessionUser } from '@/features/auth/session'

/** Proveedores: mostrador (admin, recepción, caja). */
export function requireSupplierUser(user: SessionUser) {
  if (!canUseSuppliers(user.role)) throw redirect({ to: '/' })
}

/** Cuentas por pagar: admin y caja. */
export function requirePayer(user: SessionUser) {
  if (!canPaySuppliers(user.role)) throw redirect({ to: '/' })
}

import { can, type Permission } from '@erp/shared'
import { redirect } from '@tanstack/react-router'
import type { SessionUser } from './session'

/** Para `beforeLoad`: quien no tiene el permiso regresa al inicio (o a `to`). La API también lo revisa. */
export function requirePermission(user: SessionUser, permission: Permission, to: '/' | '/parts' = '/') {
  if (!can(user.role, permission)) throw redirect({ to })
}

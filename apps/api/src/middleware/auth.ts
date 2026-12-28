import { type Permission, PERMISSIONS, type Role, roleSchema } from '@erp/shared'
import { createMiddleware } from 'hono/factory'
import type { Auth } from '../modules/users/auth.ts'

export type SessionUser = {
  id: string
  workshopId: string
  name: string
  email: string
  role: Role
}

export type AppEnv = { Variables: { user: SessionUser | null } }
export type AuthedEnv = { Variables: { user: SessionUser } }

/** Carga la sesión (si hay) en `c.var.usuario`. No rechaza peticiones. */
export function loadSession(auth: Auth) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    const role = roleSchema.safeParse(session?.user.role)
    c.set(
      'user',
      session && role.success && !session.user.banned
        ? {
            id: session.user.id,
            workshopId: session.user.workshopId,
            name: session.user.name,
            email: session.user.email,
            role: role.data,
          }
        : null,
    )
    await next()
  })
}

/** 401 si no hay sesión; 403 si el rol no está en la lista (lista vacía = cualquier rol). */
export function requireRole(...roles: Role[]) {
  return createMiddleware<AuthedEnv>(async (c, next) => {
    const user = (c.var as AppEnv['Variables']).user
    if (!user) return c.json({ error: 'No has iniciado sesión' }, 401)
    if (roles.length > 0 && !roles.includes(user.role)) {
      return c.json({ error: 'No tienes permiso para esta acción' }, 403)
    }
    await next()
  })
}

/** 403 si el rol no tiene el permiso (`PERMISSIONS`, en `@erp/shared`). */
export const requirePermission = (permission: Permission) => requireRole(...PERMISSIONS[permission])

export const requireSession = requireRole()

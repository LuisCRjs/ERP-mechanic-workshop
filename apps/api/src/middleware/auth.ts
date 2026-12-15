import { type Rol, rolSchema } from '@erp/shared'
import { createMiddleware } from 'hono/factory'
import type { Auth } from '../modules/usuarios/auth.ts'

export type UsuarioSesion = {
  id: string
  tallerId: string
  name: string
  email: string
  role: Rol
}

export type AppEnv = { Variables: { usuario: UsuarioSesion | null } }
export type AuthedEnv = { Variables: { usuario: UsuarioSesion } }

/** Carga la sesión (si hay) en `c.var.usuario`. No rechaza peticiones. */
export function cargarSesion(auth: Auth) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const sesion = await auth.api.getSession({ headers: c.req.raw.headers })
    const role = rolSchema.safeParse(sesion?.user.role)
    c.set(
      'usuario',
      sesion && role.success && !sesion.user.banned
        ? {
            id: sesion.user.id,
            tallerId: sesion.user.tallerId,
            name: sesion.user.name,
            email: sesion.user.email,
            role: role.data,
          }
        : null,
    )
    await next()
  })
}

/** 401 si no hay sesión; 403 si el rol no está en la lista (lista vacía = cualquier rol). */
export function requiereRol(...roles: Rol[]) {
  return createMiddleware<AuthedEnv>(async (c, next) => {
    const usuario = (c.var as AppEnv['Variables']).usuario
    if (!usuario) return c.json({ error: 'No has iniciado sesión' }, 401)
    if (roles.length > 0 && !roles.includes(usuario.role)) {
      return c.json({ error: 'No tienes permiso para esta acción' }, 403)
    }
    await next()
  })
}

export const requiereSesion = requiereRol()

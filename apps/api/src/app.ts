import { type Db, sql } from '@erp/db'
import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { ErrorDeNegocio } from './lib/errores.ts'
import { type AppEnv, cargarSesion } from './middleware/auth.ts'
import { clientesRoutes } from './modules/clientes/routes.ts'
import { createClientesRepo } from './modules/clientes/repo.ts'
import { createClientesService } from './modules/clientes/service.ts'
import { healthRoutes } from './modules/health/routes.ts'
import type { Auth } from './modules/usuarios/auth.ts'
import { createUsuariosRepo } from './modules/usuarios/repo.ts'
import { usuariosRoutes } from './modules/usuarios/routes.ts'
import { createUsuariosService } from './modules/usuarios/service.ts'

export type AppDeps = {
  db: Db
  auth: Auth
  version: string
  logRequests?: boolean
}

/** Construye la app a partir de sus dependencias (BD y auth), para poder testearla. */
export function createApp({ db, auth, version, logRequests }: AppDeps) {
  const usuarios = createUsuariosService({ auth, repo: createUsuariosRepo(db) })
  const clientes = createClientesService({ repo: createClientesRepo(db) })

  const app = new Hono<AppEnv>().basePath('/api')

  if (logRequests) app.use(logger())
  app.use(secureHeaders())

  app.route(
    '/health',
    healthRoutes({
      version,
      pingDb: async () => {
        await db.execute(sql`select 1`)
      },
    }),
  )

  // Los endpoints de administración de Better Auth no filtran por taller;
  // la gestión de usuarios pasa siempre por el módulo `usuarios`.
  app.all('/auth/admin/*', (c) => c.json({ error: 'No encontrado' }, 404))
  app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))

  app.use(cargarSesion(auth))
  app.route('/usuarios', usuariosRoutes(usuarios))
  app.route('/clientes', clientesRoutes(clientes))

  app.notFound((c) => c.json({ error: 'No encontrado' }, 404))
  app.onError((err, c) => {
    if (err instanceof ErrorDeNegocio) return c.json({ error: err.message }, err.status)
    console.error(err)
    return c.json({ error: 'Error interno' }, 500)
  })

  return { app, usuarios }
}

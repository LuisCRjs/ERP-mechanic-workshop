import { type Db, sql } from '@erp/db'
import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { BusinessError } from './lib/errors.ts'
import { type AppEnv, loadSession } from './middleware/auth.ts'
import { customersRoutes } from './modules/customers/routes.ts'
import { createCustomersRepo } from './modules/customers/repo.ts'
import { createCustomersService } from './modules/customers/service.ts'
import { createVehiclesRepo } from './modules/vehicles/repo.ts'
import { vehiclesRoutes } from './modules/vehicles/routes.ts'
import { createVehiclesService } from './modules/vehicles/service.ts'
import { healthRoutes } from './modules/health/routes.ts'
import type { Auth } from './modules/users/auth.ts'
import { createUsersRepo } from './modules/users/repo.ts'
import { usersRoutes } from './modules/users/routes.ts'
import { createUsersService } from './modules/users/service.ts'

export type AppDeps = {
  db: Db
  auth: Auth
  version: string
  logRequests?: boolean
}

/** Construye la app a partir de sus dependencias (BD y auth), para poder testearla. */
export function createApp({ db, auth, version, logRequests }: AppDeps) {
  const users = createUsersService({ auth, repo: createUsersRepo(db) })
  const customers = createCustomersService({ repo: createCustomersRepo(db) })
  const vehicles = createVehiclesService({ repo: createVehiclesRepo(db), customers })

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

  app.use(loadSession(auth))
  app.route('/users', usersRoutes(users))
  app.route('/customers', customersRoutes(customers))
  app.route('/vehicles', vehiclesRoutes(vehicles))

  app.notFound((c) => c.json({ error: 'No encontrado' }, 404))
  app.onError((err, c) => {
    if (err instanceof BusinessError) {
      return c.json(err.fields ? { error: err.message, fields: err.fields } : { error: err.message }, err.status)
    }
    console.error(err)
    return c.json({ error: 'Error interno' }, 500)
  })

  return { app, users }
}

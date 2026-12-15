import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { type HealthDeps, healthRoutes } from './modules/health/routes.ts'

export type AppDeps = {
  health: HealthDeps
  logRequests?: boolean
}

/** Construye la app sin efectos secundarios (sin conectar a la BD), para poder testearla. */
export function createApp(deps: AppDeps) {
  const app = new Hono().basePath('/api')

  if (deps.logRequests) app.use(logger())
  app.use(secureHeaders())

  app.route('/health', healthRoutes(deps.health))

  app.notFound((c) => c.json({ error: 'No encontrado' }, 404))
  app.onError((err, c) => {
    console.error(err)
    return c.json({ error: 'Error interno' }, 500)
  })

  return app
}

export type AppType = ReturnType<typeof createApp>

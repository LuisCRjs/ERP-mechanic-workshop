import type { HealthResponse } from '@erp/shared'
import { Hono } from 'hono'

export type HealthDeps = {
  /** Debe resolver si la base responde; lanzar si no. */
  pingDb: () => Promise<void>
  version: string
}

export function healthRoutes({ pingDb, version }: HealthDeps) {
  return new Hono().get('/', async (c) => {
    let db: HealthResponse['db'] = 'ok'
    try {
      await pingDb()
    } catch {
      db = 'error'
    }
    const body: HealthResponse = {
      status: db === 'ok' ? 'ok' : 'degraded',
      db,
      version,
      time: new Date().toISOString(),
    }
    return c.json(body, db === 'ok' ? 200 : 503)
  })
}

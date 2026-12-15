import { healthResponseSchema } from '@erp/shared'
import { describe, expect, it } from 'vitest'
import { healthRoutes } from './routes.ts'

describe('GET /health', () => {
  it('responde 200 y db=ok cuando la base responde', async () => {
    const res = await healthRoutes({ version: 'test', pingDb: async () => {} }).request('/')
    expect(res.status).toBe(200)
    const body = healthResponseSchema.parse(await res.json())
    expect(body).toMatchObject({ status: 'ok', db: 'ok', version: 'test' })
  })

  it('responde 503 y status=degraded cuando la base falla', async () => {
    const routes = healthRoutes({
      version: 'test',
      pingDb: async () => {
        throw new Error('sin conexión')
      },
    })
    const res = await routes.request('/')
    expect(res.status).toBe(503)
    expect(healthResponseSchema.parse(await res.json())).toMatchObject({ status: 'degraded', db: 'error' })
  })
})

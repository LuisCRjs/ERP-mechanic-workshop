import { healthResponseSchema } from '@erp/shared'
import { describe, expect, it } from 'vitest'
import { createApp } from './app.ts'

describe('GET /api/health', () => {
  it('responde 200 y db=ok cuando la base responde', async () => {
    const app = createApp({ health: { version: 'test', pingDb: async () => {} } })
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    const body = healthResponseSchema.parse(await res.json())
    expect(body).toMatchObject({ status: 'ok', db: 'ok', version: 'test' })
  })

  it('responde 503 y status=degraded cuando la base falla', async () => {
    const app = createApp({
      health: {
        version: 'test',
        pingDb: async () => {
          throw new Error('sin conexión')
        },
      },
    })
    const res = await app.request('/api/health')
    expect(res.status).toBe(503)
    const body = healthResponseSchema.parse(await res.json())
    expect(body).toMatchObject({ status: 'degraded', db: 'error' })
  })

  it('devuelve 404 JSON en rutas inexistentes', async () => {
    const app = createApp({ health: { version: 'test', pingDb: async () => {} } })
    const res = await app.request('/api/no-existe')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'No encontrado' })
  })
})

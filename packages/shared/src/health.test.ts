import { describe, expect, it } from 'vitest'
import { healthResponseSchema } from './health.ts'

describe('healthResponseSchema', () => {
  it('acepta una respuesta válida', () => {
    const parsed = healthResponseSchema.parse({
      status: 'ok',
      db: 'ok',
      version: '0.0.0',
      time: new Date().toISOString(),
    })
    expect(parsed.status).toBe('ok')
  })

  it('rechaza un estado desconocido', () => {
    const result = healthResponseSchema.safeParse({
      status: 'meh',
      db: 'ok',
      version: '0.0.0',
      time: new Date().toISOString(),
    })
    expect(result.success).toBe(false)
  })
})

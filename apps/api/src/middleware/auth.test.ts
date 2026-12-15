import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { type AppEnv, requireRole, requireSession, type SessionUser } from './auth.ts'

const user = (role: SessionUser['role']): SessionUser => ({
  id: 'u1',
  workshopId: 't1',
  name: 'Prueba',
  email: 'p@x.com',
  role,
})

function app(current: SessionUser | null, mw: ReturnType<typeof requireRole>) {
  return new Hono<AppEnv>()
    .use(async (c, next) => {
      c.set('user', current)
      await next()
    })
    .get('/', mw, (c) => c.text('ok'))
}

describe('requireRole', () => {
  it('401 sin sesión', async () => {
    expect((await app(null, requireSession).request('/')).status).toBe(401)
  })

  it('requiereSesion deja pasar cualquier rol', async () => {
    expect((await app(user('mechanic'), requireSession).request('/')).status).toBe(200)
  })

  it('403 si el rol no está permitido', async () => {
    expect((await app(user('cashier'), requireRole('admin', 'reception')).request('/')).status).toBe(403)
  })

  it('200 si el rol está permitido', async () => {
    expect((await app(user('reception'), requireRole('admin', 'reception')).request('/')).status).toBe(200)
  })
})

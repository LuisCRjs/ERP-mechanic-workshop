import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { type AppEnv, requiereRol, requiereSesion, type UsuarioSesion } from './auth.ts'

const usuario = (role: UsuarioSesion['role']): UsuarioSesion => ({
  id: 'u1',
  tallerId: 't1',
  name: 'Prueba',
  email: 'p@x.com',
  role,
})

function app(actual: UsuarioSesion | null, mw: ReturnType<typeof requiereRol>) {
  return new Hono<AppEnv>()
    .use(async (c, next) => {
      c.set('usuario', actual)
      await next()
    })
    .get('/', mw, (c) => c.text('ok'))
}

describe('requiereRol', () => {
  it('401 sin sesión', async () => {
    expect((await app(null, requiereSesion).request('/')).status).toBe(401)
  })

  it('requiereSesion deja pasar cualquier rol', async () => {
    expect((await app(usuario('mecanico'), requiereSesion).request('/')).status).toBe(200)
  })

  it('403 si el rol no está permitido', async () => {
    expect((await app(usuario('caja'), requiereRol('admin', 'recepcion')).request('/')).status).toBe(403)
  })

  it('200 si el rol está permitido', async () => {
    expect((await app(usuario('recepcion'), requiereRol('admin', 'recepcion')).request('/')).status).toBe(200)
  })
})

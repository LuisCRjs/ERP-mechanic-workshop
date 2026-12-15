import { type Usuario, usuarioSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, crearEntorno } from './helpers.ts'

let env: Awaited<ReturnType<typeof crearEntorno>>
let cookieAdmin: string

beforeAll(async () => {
  env = await crearEntorno()
  cookieAdmin = await env.login(ADMIN.email, ADMIN.password)
})
afterAll(() => env.cerrar())

async function crearUsuario(datos: { name: string; email: string; password: string; role: string }) {
  const res = await env.pedir('/api/usuarios', { method: 'POST', body: datos, cookie: cookieAdmin })
  expect(res.status).toBe(201)
  return usuarioSchema.parse(await res.json())
}

describe('login', () => {
  it('rechaza contraseña incorrecta', async () => {
    await expect(env.login(ADMIN.email, 'incorrecta')).rejects.toMatchObject({ status: 401 })
  })

  it('no permite registro público', async () => {
    const res = await env.pedir('/api/auth/sign-up/email', {
      method: 'POST',
      body: { name: 'Intruso', email: 'intruso@x.com', password: 'password123' },
    })
    expect(res.status).toBeGreaterThanOrEqual(400)
  })

  it('la sesión expone rol y taller', async () => {
    const res = await env.pedir('/api/auth/get-session', { cookie: cookieAdmin })
    const body = (await res.json()) as { user: { role: string; tallerId: string } }
    expect(body.user.role).toBe('admin')
    expect(body.user.tallerId).toBeTruthy()
  })

  it('bloquea los endpoints admin de Better Auth', async () => {
    const res = await env.pedir('/api/auth/admin/list-users', { cookie: cookieAdmin })
    expect(res.status).toBe(404)
  })
})

describe('/api/usuarios', () => {
  let mecanico: Usuario

  beforeAll(async () => {
    mecanico = await crearUsuario({
      name: 'Juan Mecánico',
      email: 'Juan@Taller.com',
      password: 'mecanico-123',
      role: 'mecanico',
    })
  })

  it('crea usuarios con el correo normalizado y en el taller del admin', async () => {
    expect(mecanico).toMatchObject({ email: 'juan@taller.com', role: 'mecanico', activo: true })
  })

  it('el nuevo usuario puede iniciar sesión', async () => {
    await expect(env.login('juan@taller.com', 'mecanico-123')).resolves.toContain('=')
  })

  it('401 sin sesión y 403 para roles que no son admin', async () => {
    expect((await env.pedir('/api/usuarios')).status).toBe(401)
    const cookie = await env.login('juan@taller.com', 'mecanico-123')
    expect((await env.pedir('/api/usuarios', { cookie })).status).toBe(403)
  })

  it('lista los usuarios del taller', async () => {
    const res = await env.pedir('/api/usuarios', { cookie: cookieAdmin })
    const lista = usuarioSchema.array().parse(await res.json())
    expect(lista.map((u) => u.email)).toEqual(expect.arrayContaining([ADMIN.email, 'juan@taller.com']))
  })

  it('400 con errores por campo si los datos son inválidos', async () => {
    const res = await env.pedir('/api/usuarios', {
      method: 'POST',
      cookie: cookieAdmin,
      body: { name: 'X', email: 'no-es-correo', password: '123', role: 'jefe' },
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { campos: Record<string, string[]> }
    expect(Object.keys(body.campos).sort()).toEqual(['email', 'name', 'password', 'role'])
  })

  it('409 si el correo ya existe', async () => {
    const res = await env.pedir('/api/usuarios', {
      method: 'POST',
      cookie: cookieAdmin,
      body: { name: 'Otro Juan', email: 'juan@taller.com', password: 'password123', role: 'caja' },
    })
    expect(res.status).toBe(409)
  })

  it('cambia nombre y rol', async () => {
    const res = await env.pedir(`/api/usuarios/${mecanico.id}`, {
      method: 'PATCH',
      cookie: cookieAdmin,
      body: { name: 'Juan Pérez', role: 'recepcion' },
    })
    expect(res.status).toBe(200)
    expect(usuarioSchema.parse(await res.json())).toMatchObject({ name: 'Juan Pérez', role: 'recepcion' })
  })

  it('desactivar cierra sus sesiones e impide el login; reactivar lo permite', async () => {
    const cookie = await env.login('juan@taller.com', 'mecanico-123')

    const res = await env.pedir(`/api/usuarios/${mecanico.id}`, {
      method: 'PATCH',
      cookie: cookieAdmin,
      body: { activo: false },
    })
    expect(usuarioSchema.parse(await res.json()).activo).toBe(false)

    const sesion = await env.pedir('/api/auth/get-session', { cookie })
    expect(await sesion.json()).toBeNull()
    await expect(env.login('juan@taller.com', 'mecanico-123')).rejects.toMatchObject({ code: 'BANNED_USER' })

    await env.pedir(`/api/usuarios/${mecanico.id}`, { method: 'PATCH', cookie: cookieAdmin, body: { activo: true } })
    await expect(env.login('juan@taller.com', 'mecanico-123')).resolves.toContain('=')
  })

  it('el admin cambia la contraseña de otro usuario', async () => {
    const res = await env.pedir(`/api/usuarios/${mecanico.id}/password`, {
      method: 'PUT',
      cookie: cookieAdmin,
      body: { password: 'nueva-clave-456' },
    })
    expect(res.status).toBe(204)
    await expect(env.login('juan@taller.com', 'mecanico-123')).rejects.toMatchObject({ status: 401 })
    await expect(env.login('juan@taller.com', 'nueva-clave-456')).resolves.toContain('=')
  })

  it('404 para un usuario que no existe', async () => {
    const res = await env.pedir('/api/usuarios/00000000-0000-4000-8000-00000000dead', {
      method: 'PATCH',
      cookie: cookieAdmin,
      body: { name: 'Fantasma' },
    })
    expect(res.status).toBe(404)
  })

  describe('reglas de protección del administrador', () => {
    let adminId: string

    beforeAll(async () => {
      const res = await env.pedir('/api/usuarios', { cookie: cookieAdmin })
      adminId = usuarioSchema.array().parse(await res.json()).find((u) => u.email === ADMIN.email)!.id
    })

    it('no puede desactivarse a sí mismo', async () => {
      const res = await env.pedir(`/api/usuarios/${adminId}`, {
        method: 'PATCH',
        cookie: cookieAdmin,
        body: { activo: false },
      })
      expect(res.status).toBe(400)
    })

    it('no puede quitarse el rol de admin', async () => {
      const res = await env.pedir(`/api/usuarios/${adminId}`, {
        method: 'PATCH',
        cookie: cookieAdmin,
        body: { role: 'caja' },
      })
      expect(res.status).toBe(400)
    })

    it('un admin puede desactivar a otro admin, pero no degradarse a sí mismo', async () => {
      const otro = await crearUsuario({ name: 'Admin Dos', email: 'admin2@x.com', password: 'admin2-clave', role: 'admin' })
      const cookieOtro = await env.login('admin2@x.com', 'admin2-clave')
      const r1 = await env.pedir(`/api/usuarios/${adminId}`, { method: 'PATCH', cookie: cookieOtro, body: { activo: false } })
      expect(r1.status).toBe(200)
      const r2 = await env.pedir(`/api/usuarios/${otro.id}`, { method: 'PATCH', cookie: cookieOtro, body: { role: 'caja' } })
      expect(r2.status).toBe(400)
      // Restaurar al primer admin para no afectar otros tests.
      await env.pedir(`/api/usuarios/${adminId}`, { method: 'PATCH', cookie: cookieOtro, body: { activo: true } })
    })
  })
})

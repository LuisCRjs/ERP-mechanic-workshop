import { type User, userSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
})
afterAll(() => env.close())

async function createUser(data: { name: string; email: string; password: string; role: string }) {
  const res = await env.request('/api/users', { method: 'POST', body: data, cookie: adminCookie })
  expect(res.status).toBe(201)
  return userSchema.parse(await res.json())
}

describe('login', () => {
  it('rechaza contraseña incorrecta', async () => {
    await expect(env.login(ADMIN.email, 'incorrecta')).rejects.toMatchObject({ status: 401 })
  })

  it('no permite registro público', async () => {
    const res = await env.request('/api/auth/sign-up/email', {
      method: 'POST',
      body: { name: 'Intruso', email: 'intruso@x.com', password: 'password123' },
    })
    expect(res.status).toBeGreaterThanOrEqual(400)
  })

  it('la sesión expone rol y taller', async () => {
    const res = await env.request('/api/auth/get-session', { cookie: adminCookie })
    const body = (await res.json()) as { user: { role: string; workshopId: string } }
    expect(body.user.role).toBe('admin')
    expect(body.user.workshopId).toBeTruthy()
  })

  it('bloquea los endpoints admin de Better Auth', async () => {
    const res = await env.request('/api/auth/admin/list-users', { cookie: adminCookie })
    expect(res.status).toBe(404)
  })
})

describe('/api/users', () => {
  let mechanic: User

  beforeAll(async () => {
    mechanic = await createUser({
      name: 'Juan Mecánico',
      email: 'Juan@Taller.com',
      password: 'mechanic-123',
      role: 'mechanic',
    })
  })

  it('crea usuarios con el correo normalizado y en el taller del admin', async () => {
    expect(mechanic).toMatchObject({ email: 'juan@taller.com', role: 'mechanic', active: true })
  })

  it('el nuevo usuario puede iniciar sesión', async () => {
    await expect(env.login('juan@taller.com', 'mechanic-123')).resolves.toContain('=')
  })

  it('401 sin sesión y 403 para roles que no son admin', async () => {
    expect((await env.request('/api/users')).status).toBe(401)
    const cookie = await env.login('juan@taller.com', 'mechanic-123')
    expect((await env.request('/api/users', { cookie })).status).toBe(403)
  })

  it('lista los usuarios del taller', async () => {
    const res = await env.request('/api/users', { cookie: adminCookie })
    const list = userSchema.array().parse(await res.json())
    expect(list.map((u) => u.email)).toEqual(expect.arrayContaining([ADMIN.email, 'juan@taller.com']))
  })

  it('400 con errores por campo si los datos son inválidos', async () => {
    const res = await env.request('/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'X', email: 'no-es-correo', password: '123', role: 'jefe' },
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { fields: Record<string, string[]> }
    expect(Object.keys(body.fields).sort()).toEqual(['email', 'name', 'password', 'role'])
  })

  it('409 si el correo ya existe', async () => {
    const res = await env.request('/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Otro Juan', email: 'juan@taller.com', password: 'password123', role: 'cashier' },
    })
    expect(res.status).toBe(409)
  })

  it('cambia nombre y rol', async () => {
    const res = await env.request(`/api/users/${mechanic.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { name: 'Juan Pérez', role: 'reception' },
    })
    expect(res.status).toBe(200)
    expect(userSchema.parse(await res.json())).toMatchObject({ name: 'Juan Pérez', role: 'reception' })
  })

  it('desactivar cierra sus sesiones e impide el login; reactivar lo permite', async () => {
    const cookie = await env.login('juan@taller.com', 'mechanic-123')

    const res = await env.request(`/api/users/${mechanic.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { active: false },
    })
    expect(userSchema.parse(await res.json()).active).toBe(false)

    const session = await env.request('/api/auth/get-session', { cookie })
    expect(await session.json()).toBeNull()
    await expect(env.login('juan@taller.com', 'mechanic-123')).rejects.toMatchObject({ code: 'BANNED_USER' })

    await env.request(`/api/users/${mechanic.id}`, { method: 'PATCH', cookie: adminCookie, body: { active: true } })
    await expect(env.login('juan@taller.com', 'mechanic-123')).resolves.toContain('=')
  })

  it('el admin cambia la contraseña de otro usuario', async () => {
    const res = await env.request(`/api/users/${mechanic.id}/password`, {
      method: 'PUT',
      cookie: adminCookie,
      body: { password: 'nueva-clave-456' },
    })
    expect(res.status).toBe(204)
    await expect(env.login('juan@taller.com', 'mechanic-123')).rejects.toMatchObject({ status: 401 })
    await expect(env.login('juan@taller.com', 'nueva-clave-456')).resolves.toContain('=')
  })

  it('cambiar la contraseña de otro usuario cierra sus sesiones', async () => {
    const cookie = await env.login('juan@taller.com', 'nueva-clave-456')
    expect((await env.request('/api/workshop', { cookie })).status).toBe(200)
    const res = await env.request(`/api/users/${mechanic.id}/password`, {
      method: 'PUT',
      cookie: adminCookie,
      body: { password: 'otra-clave-789' },
    })
    expect(res.status).toBe(204)
    expect((await env.request('/api/workshop', { cookie })).status).toBe(401)
  })

  it('cambiar la propia contraseña conserva esa sesión y cierra las demás', async () => {
    const own = await createUser({ name: 'Admin Tres', email: 'admin3@x.com', password: 'admin3-clave', role: 'admin' })
    const current = await env.login('admin3@x.com', 'admin3-clave')
    const stolen = await env.login('admin3@x.com', 'admin3-clave')
    const res = await env.request(`/api/users/${own.id}/password`, {
      method: 'PUT',
      cookie: current,
      body: { password: 'admin3-nueva' },
    })
    expect(res.status).toBe(204)
    expect((await env.request('/api/workshop', { cookie: current })).status).toBe(200)
    expect((await env.request('/api/workshop', { cookie: stolen })).status).toBe(401)
    // No dejar otro administrador activo para las pruebas siguientes.
    await env.request(`/api/users/${own.id}`, { method: 'PATCH', cookie: adminCookie, body: { active: false } })
  })

  it('404 para un usuario que no existe', async () => {
    const res = await env.request('/api/users/00000000-0000-4000-8000-00000000dead', {
      method: 'PATCH',
      cookie: adminCookie,
      body: { name: 'Fantasma' },
    })
    expect(res.status).toBe(404)
  })

  describe('reglas de protección del administrador', () => {
    let adminId: string

    beforeAll(async () => {
      const res = await env.request('/api/users', { cookie: adminCookie })
      adminId = userSchema.array().parse(await res.json()).find((u) => u.email === ADMIN.email)!.id
    })

    it('no puede desactivarse a sí mismo', async () => {
      const res = await env.request(`/api/users/${adminId}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: { active: false },
      })
      expect(res.status).toBe(400)
    })

    it('no puede quitarse el rol de admin', async () => {
      const res = await env.request(`/api/users/${adminId}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: { role: 'cashier' },
      })
      expect(res.status).toBe(400)
    })

    it('un admin puede desactivar a otro admin, pero no degradarse a sí mismo', async () => {
      const other = await createUser({ name: 'Admin Dos', email: 'admin2@x.com', password: 'admin2-clave', role: 'admin' })
      const otherCookie = await env.login('admin2@x.com', 'admin2-clave')
      const r1 = await env.request(`/api/users/${adminId}`, { method: 'PATCH', cookie: otherCookie, body: { active: false } })
      expect(r1.status).toBe(200)
      const r2 = await env.request(`/api/users/${other.id}`, { method: 'PATCH', cookie: otherCookie, body: { role: 'cashier' } })
      expect(r2.status).toBe(400)
      // Restaurar al primer admin para no afectar otros tests.
      await env.request(`/api/users/${adminId}`, { method: 'PATCH', cookie: otherCookie, body: { active: true } })
    })
  })
})

import { type Cliente, clienteSchema, paginaClientesSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, crearEntorno } from './helpers.ts'

let env: Awaited<ReturnType<typeof crearEntorno>>
let cookieAdmin: string
let cookieMecanico: string

const datos = (extra: Record<string, string> = {}) => ({
  nombre: 'Cliente',
  telefono: '5500000000',
  email: '',
  rfc: '',
  direccion: '',
  notas: '',
  ...extra,
})

async function crear(extra: Record<string, string>) {
  const res = await env.pedir('/api/clientes', { method: 'POST', cookie: cookieAdmin, body: datos(extra) })
  expect(res.status).toBe(201)
  return clienteSchema.parse(await res.json())
}

async function buscar(q: string, pagina?: number) {
  const params = new URLSearchParams({ q })
  if (pagina) params.set('pagina', String(pagina))
  const res = await env.pedir(`/api/clientes?${params}`, { cookie: cookieAdmin })
  expect(res.status).toBe(200)
  return paginaClientesSchema.parse(await res.json())
}

beforeAll(async () => {
  env = await crearEntorno()
  cookieAdmin = await env.login(ADMIN.email, ADMIN.password)
  await env.pedir('/api/usuarios', {
    method: 'POST',
    cookie: cookieAdmin,
    body: { name: 'Mecánico Clientes', email: 'mec-clientes@x.com', password: 'mecanico-123', role: 'mecanico' },
  })
  cookieMecanico = await env.login('mec-clientes@x.com', 'mecanico-123')
})
afterAll(() => env.cerrar())

describe('/api/clientes', () => {
  let juan: Cliente

  beforeAll(async () => {
    juan = await crear({
      nombre: 'Juan Carlos Pérez',
      telefono: '(55) 1234-5678',
      email: 'Juan@Correo.MX',
      rfc: 'pecj800101ab1',
    })
    await crear({ nombre: 'María López', telefono: '33 9876 5432' })
    await crear({ nombre: 'Refacciones 100% Garantía SA', telefono: '8111112222', rfc: 'RGA010101XY9' })
  })

  it('crea el cliente normalizando teléfono, correo y RFC', () => {
    expect(juan).toMatchObject({
      nombre: 'Juan Carlos Pérez',
      telefono: '5512345678',
      email: 'juan@correo.mx',
      rfc: 'PECJ800101AB1',
      direccion: null,
    })
  })

  it('acepta los opcionales como null (así los manda el formulario ya validado)', async () => {
    const res = await env.pedir('/api/clientes', {
      method: 'POST',
      cookie: cookieAdmin,
      body: { nombre: 'Ana Gómez', telefono: '8122334455', email: null, rfc: null, direccion: null, notas: null },
    })
    expect(res.status).toBe(201)
  })

  it('400 con errores por campo', async () => {
    const res = await env.pedir('/api/clientes', {
      method: 'POST',
      cookie: cookieAdmin,
      body: datos({ nombre: '', telefono: '12', email: 'no', rfc: 'X' }),
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { campos: Record<string, string[]> }
    expect(Object.keys(body.campos).sort()).toEqual(['email', 'nombre', 'rfc', 'telefono'])
  })

  describe('búsqueda', () => {
    it.each([
      ['perez', 'sin acentos'],
      ['juan PÉREZ', 'varias palabras en desorden de mayúsculas'],
      ['carlos juan', 'palabras en otro orden'],
      ['1234-5678', 'teléfono con guion'],
      ['55 1234 56', 'teléfono con espacios'],
      ['juan@correo', 'correo'],
      ['pecj80', 'RFC'],
    ])('"%s" encuentra a Juan (%s)', async (q) => {
      const { items } = await buscar(q)
      expect(items.map((c) => c.id)).toContain(juan.id)
    })

    it('todas las palabras deben coincidir', async () => {
      expect((await buscar('juan lopez')).total).toBe(0)
    })

    it('trata % y _ como texto, no como comodines', async () => {
      expect((await buscar('100%')).items.map((c) => c.nombre)).toEqual(['Refacciones 100% Garantía SA'])
      expect((await buscar('_')).total).toBe(0)
    })

    it('sin búsqueda lista todos ordenados por nombre', async () => {
      const { items, total } = await buscar('')
      expect(total).toBeGreaterThanOrEqual(3)
      const nombres = items.map((c) => c.nombre)
      expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, 'es')))
    })

    it('pagina de 20 en 20', async () => {
      for (let i = 0; i < 21; i++) {
        await crear({ nombre: `Paginado ${String(i).padStart(2, '0')}`, telefono: `44400000${String(i).padStart(2, '0')}` })
      }
      const p1 = await buscar('paginado')
      const p2 = await buscar('paginado', 2)
      expect(p1).toMatchObject({ total: 21, pagina: 1, porPagina: 20 })
      expect(p1.items).toHaveLength(20)
      expect(p2.items.map((c) => c.nombre)).toEqual(['Paginado 20'])
    })
  })

  it('obtiene un cliente por id', async () => {
    const res = await env.pedir(`/api/clientes/${juan.id}`, { cookie: cookieAdmin })
    expect(clienteSchema.parse(await res.json()).nombre).toBe('Juan Carlos Pérez')
  })

  it('edita un cliente', async () => {
    const res = await env.pedir(`/api/clientes/${juan.id}`, {
      method: 'PUT',
      cookie: cookieAdmin,
      body: datos({ nombre: 'Juan Carlos Pérez Ruiz', telefono: '5512345678', direccion: 'Av. Siempre Viva 742' }),
    })
    expect(res.status).toBe(200)
    const editado = clienteSchema.parse(await res.json())
    expect(editado).toMatchObject({ nombre: 'Juan Carlos Pérez Ruiz', direccion: 'Av. Siempre Viva 742', email: null })
    expect(editado.updatedAt.getTime()).toBeGreaterThan(juan.updatedAt.getTime())
  })

  it('404 para un cliente que no existe', async () => {
    const id = '00000000-0000-4000-8000-00000000dead'
    expect((await env.pedir(`/api/clientes/${id}`, { cookie: cookieAdmin })).status).toBe(404)
    const res = await env.pedir(`/api/clientes/${id}`, { method: 'PUT', cookie: cookieAdmin, body: datos() })
    expect(res.status).toBe(404)
  })

  describe('permisos', () => {
    it('401 sin sesión', async () => {
      expect((await env.pedir('/api/clientes')).status).toBe(401)
    })

    it('el mecánico consulta pero no crea ni edita', async () => {
      expect((await env.pedir('/api/clientes', { cookie: cookieMecanico })).status).toBe(200)
      const post = await env.pedir('/api/clientes', { method: 'POST', cookie: cookieMecanico, body: datos() })
      expect(post.status).toBe(403)
      const put = await env.pedir(`/api/clientes/${juan.id}`, { method: 'PUT', cookie: cookieMecanico, body: datos() })
      expect(put.status).toBe(403)
    })
  })
})

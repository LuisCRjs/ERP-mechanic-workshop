import { type Customer, customerImportResultSchema, customerSchema, customerListSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let mechanicCookie: string

const data = (extra: Record<string, string> = {}) => ({
  name: 'Cliente',
  phone: '5500000000',
  email: '',
  rfc: '',
  address: '',
  notes: '',
  ...extra,
})

async function create(extra: Record<string, string>) {
  const res = await env.request('/api/customers', { method: 'POST', cookie: adminCookie, body: data(extra) })
  expect(res.status).toBe(201)
  return customerSchema.parse(await res.json())
}

async function search(q: string, page?: number) {
  const params = new URLSearchParams({ q })
  if (page) params.set('page', String(page))
  const res = await env.request(`/api/customers?${params}`, { cookie: adminCookie })
  expect(res.status).toBe(200)
  return customerListSchema.parse(await res.json())
}

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  await env.request('/api/users', {
    method: 'POST',
    cookie: adminCookie,
    body: { name: 'Mecánico Clientes', email: 'mec-customers@x.com', password: 'mechanic-123', role: 'mechanic' },
  })
  mechanicCookie = await env.login('mec-customers@x.com', 'mechanic-123')
})
afterAll(() => env.close())

describe('/api/customers', () => {
  let juan: Customer

  beforeAll(async () => {
    juan = await create({
      name: 'Juan Carlos Pérez',
      phone: '(55) 1234-5678',
      email: 'Juan@Correo.MX',
      rfc: 'pecj800101ab1',
    })
    await create({ name: 'María López', phone: '33 9876 5432' })
    await create({ name: 'Refacciones 100% Garantía SA', phone: '8111112222', rfc: 'RGA010101XY9' })
  })

  it('crea el cliente normalizando teléfono, correo y RFC', () => {
    expect(juan).toMatchObject({
      name: 'Juan Carlos Pérez',
      phone: '5512345678',
      email: 'juan@correo.mx',
      rfc: 'PECJ800101AB1',
      address: null,
    })
  })

  it('acepta los opcionales como null (así los manda el formulario ya validado)', async () => {
    const res = await env.request('/api/customers', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Ana Gómez', phone: '8122334455', email: null, rfc: null, address: null, notes: null },
    })
    expect(res.status).toBe(201)
  })

  it('400 con errores por campo', async () => {
    const res = await env.request('/api/customers', {
      method: 'POST',
      cookie: adminCookie,
      body: data({ name: '', phone: '12', email: 'no', rfc: 'X' }),
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { fields: Record<string, string[]> }
    expect(Object.keys(body.fields).sort()).toEqual(['email', 'name', 'phone', 'rfc'])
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
      const { items } = await search(q)
      expect(items.map((c) => c.id)).toContain(juan.id)
    })

    it('todas las palabras deben coincidir', async () => {
      expect((await search('juan lopez')).total).toBe(0)
    })

    it('trata % y _ como texto, no como comodines', async () => {
      expect((await search('100%')).items.map((c) => c.name)).toEqual(['Refacciones 100% Garantía SA'])
      expect((await search('_')).total).toBe(0)
    })

    it('sin búsqueda lista todos ordenados por nombre', async () => {
      const { items, total } = await search('')
      expect(total).toBeGreaterThanOrEqual(3)
      const names = items.map((c) => c.name)
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'es')))
    })

    it('ordena como en español: acentos, Ñ y minúsculas en su lugar', async () => {
      for (const name of ['zacarías Colación', 'Óscar Colación', 'Ñoño Colación', 'Nadia Colación', 'Ángel Colación']) {
        await create({ name })
      }
      expect((await search('colacion')).items.map((c) => c.name)).toEqual([
        'Ángel Colación',
        'Nadia Colación',
        'Ñoño Colación',
        'Óscar Colación',
        'zacarías Colación',
      ])
    })

    it('pagina de 20 en 20', async () => {
      for (let i = 0; i < 21; i++) {
        await create({ name: `Paginado ${String(i).padStart(2, '0')}`, phone: `44400000${String(i).padStart(2, '0')}` })
      }
      const p1 = await search('paginado')
      const p2 = await search('paginado', 2)
      expect(p1).toMatchObject({ total: 21, page: 1, perPage: 20 })
      expect(p1.items).toHaveLength(20)
      expect(p2.items.map((c) => c.name)).toEqual(['Paginado 20'])
    })
  })

  it('obtiene un cliente por id', async () => {
    const res = await env.request(`/api/customers/${juan.id}`, { cookie: adminCookie })
    expect(customerSchema.parse(await res.json()).name).toBe('Juan Carlos Pérez')
  })

  it('edita un cliente', async () => {
    const res = await env.request(`/api/customers/${juan.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: data({ name: 'Juan Carlos Pérez Ruiz', phone: '5512345678', address: 'Av. Siempre Viva 742' }),
    })
    expect(res.status).toBe(200)
    const edited = customerSchema.parse(await res.json())
    expect(edited).toMatchObject({ name: 'Juan Carlos Pérez Ruiz', address: 'Av. Siempre Viva 742', email: null })
    expect(edited.updatedAt.getTime()).toBeGreaterThan(juan.updatedAt.getTime())
  })

  it('404 para un cliente que no existe', async () => {
    const id = '00000000-0000-4000-8000-00000000dead'
    expect((await env.request(`/api/customers/${id}`, { cookie: adminCookie })).status).toBe(404)
    const res = await env.request(`/api/customers/${id}`, { method: 'PUT', cookie: adminCookie, body: data() })
    expect(res.status).toBe(404)
  })

  describe('permissions', () => {
    it('401 sin sesión', async () => {
      expect((await env.request('/api/customers')).status).toBe(401)
    })

    it('el mecánico consulta pero no crea ni edita', async () => {
      expect((await env.request('/api/customers', { cookie: mechanicCookie })).status).toBe(200)
      const post = await env.request('/api/customers', { method: 'POST', cookie: mechanicCookie, body: data() })
      expect(post.status).toBe(403)
      const put = await env.request(`/api/customers/${juan.id}`, { method: 'PUT', cookie: mechanicCookie, body: data() })
      expect(put.status).toBe(403)
    })
  })
})

describe('POST /api/customers/import', () => {
  const header = {
    'Nombre del cliente': 'IMPORTADO UNO  SA',
    RFC: 'IUN010101AB1',
    Móvil: '61 275 37',
    Email: 'a@x.com, b@x.com',
    'Término de pago': '15 días',
    'Lista de precios - Nombre de la lista': 'NO EXISTE',
    'Domicilio calle': 'CALLE 3',
    'Domicilio número exterior': '10',
    'Domicilio localidad': '',
  }

  it('importa limpiando los datos y no duplica al repetir', async () => {
    const rows = [header, { ...header, 'Nombre del cliente': ' ', RFC: '' }]
    const res = await env.request('/api/customers/import', { method: 'POST', cookie: adminCookie, body: { rows } })
    expect(res.status).toBe(200)
    const out = customerImportResultSchema.parse(await res.json())
    expect(out.imported).toBe(1)
    expect(out.errors).toEqual([{ row: 3, message: 'Falta el nombre del cliente' }])
    expect(out.warnings.length).toBeGreaterThan(0)

    const [found] = (await search('IMPORTADO UNO')).items
    expect(found).toMatchObject({ name: 'IMPORTADO UNO SA', phone: '', email: 'a@x.com', address: 'CALLE 3 10' })
    expect(found?.notes).toContain('Teléfono original: 61 275 37')

    const again = customerImportResultSchema.parse(
      await (await env.request('/api/customers/import', { method: 'POST', cookie: adminCookie, body: { rows: [header] } })).json(),
    )
    expect(again.imported).toBe(0)
    expect(again.skipped).toHaveLength(1)
  })

  it('solo el Administrador importa', async () => {
    const res = await env.request('/api/customers/import', { method: 'POST', cookie: mechanicCookie, body: { rows: [header] } })
    expect(res.status).toBe(403)
  })
})

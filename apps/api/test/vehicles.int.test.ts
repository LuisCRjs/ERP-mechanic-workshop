import { type Customer, customerSchema, type Vehicle, vehicleListSchema, vehicleSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let mechanicCookie: string
let ana: Customer
let beto: Customer

const data = (extra: Record<string, unknown> = {}) => ({
  customerId: ana.id,
  plates: '',
  vin: '',
  make: 'Nissan',
  model: 'Versa',
  year: '',
  color: '',
  engine: '',
  notes: '',
  ...extra,
})

async function createCustomer(name: string, phone: string) {
  const res = await env.request('/api/customers', { method: 'POST', cookie: adminCookie, body: { name, phone, email: null, rfc: null, address: null, notes: null } })
  expect(res.status).toBe(201)
  return customerSchema.parse(await res.json())
}

async function create(extra: Record<string, unknown>) {
  const res = await env.request('/api/vehicles', { method: 'POST', cookie: adminCookie, body: data(extra) })
  expect(res.status).toBe(201)
  return vehicleSchema.parse(await res.json())
}

async function search(params: Record<string, string>) {
  const res = await env.request(`/api/vehicles?${new URLSearchParams(params)}`, { cookie: adminCookie })
  expect(res.status).toBe(200)
  return vehicleListSchema.parse(await res.json())
}

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  await env.request('/api/users', {
    method: 'POST',
    cookie: adminCookie,
    body: { name: 'Mecánico Vehículos', email: 'mec-vehicles@x.com', password: 'mechanic-123', role: 'mechanic' },
  })
  mechanicCookie = await env.login('mec-vehicles@x.com', 'mechanic-123')
  ana = await createCustomer('Ana Vehículos', '5511110000')
  beto = await createCustomer('Beto Vehículos', '5522220000')
})
afterAll(() => env.close())

describe('/api/vehicles', () => {
  let versa: Vehicle

  beforeAll(async () => {
    versa = await create({
      plates: 'abc-123-d',
      vin: '3n1cn7ad5kl812345',
      year: '2019',
      color: 'Rojo',
      engine: '1.6L Advance',
    })
    await create({ make: 'Volkswagen', model: 'Jetta', plates: 'XYZ9876', year: 2015 })
    await create({ customerId: beto.id, make: 'Chevrolet', model: 'Aveo' })
  })

  it('crea el vehículo normalizado y con su dueño', () => {
    expect(versa).toMatchObject({
      customerId: ana.id,
      customer: { id: ana.id, name: 'Ana Vehículos', phone: '5511110000' },
      plates: 'ABC123D',
      vin: '3N1CN7AD5KL812345',
      make: 'Nissan',
      model: 'Versa',
      year: 2019,
      color: 'Rojo',
      engine: '1.6L Advance',
      notes: null,
    })
  })

  it('400 con errores por campo', async () => {
    const res = await env.request('/api/vehicles', {
      method: 'POST',
      cookie: adminCookie,
      body: data({ make: '', model: '', plates: 'A', vin: 'corto', year: '1800' }),
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { fields: Record<string, string[]> }
    expect(Object.keys(body.fields).sort()).toEqual(['make', 'model', 'plates', 'vin', 'year'])
  })

  it('400 si el cliente no existe', async () => {
    const res = await env.request('/api/vehicles', {
      method: 'POST',
      cookie: adminCookie,
      body: data({ customerId: '00000000-0000-4000-8000-00000000dead' }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ fields: { customerId: ['Cliente no encontrado'] } })
  })

  describe('duplicados', () => {
    it('409 en el campo de placas, aunque vengan escritas distinto', async () => {
      const res = await env.request('/api/vehicles', {
        method: 'POST',
        cookie: adminCookie,
        body: data({ customerId: beto.id, plates: 'abc 123 d' }),
      })
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ fields: { plates: ['Ya existe un vehículo con esas placas'] } })
    })

    it('409 en el campo de VIN', async () => {
      const res = await env.request('/api/vehicles', {
        method: 'POST',
        cookie: adminCookie,
        body: data({ vin: '3N1CN7AD5KL812345' }),
      })
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ fields: { vin: ['Ya existe un vehículo con ese VIN'] } })
    })

    it('varios vehículos sin placas ni VIN no chocan', async () => {
      await create({ make: 'Ford', model: 'Ka' })
      await create({ make: 'Ford', model: 'Fiesta' })
    })
  })

  describe('búsqueda', () => {
    it.each([
      ['abc-123', 'placas con guion'],
      ['abc123d', 'placas en minúsculas'],
      ['KL8123', 'parte del VIN'],
      ['nissan', 'marca'],
      ['versa rojo', 'modelo y color'],
      ['2019', 'año'],
    ])('"%s" encuentra el Versa (%s)', async (q) => {
      expect((await search({ q })).items.map((v) => v.id)).toContain(versa.id)
    })

    it('todas las palabras deben coincidir', async () => {
      expect((await search({ q: 'versa jetta' })).total).toBe(0)
    })

    it('filtra por cliente', async () => {
      const { items } = await search({ customerId: beto.id })
      expect(items.map((v) => v.model)).toEqual(['Aveo'])
      expect(items[0]!.customer.name).toBe('Beto Vehículos')
    })
  })

  it('obtiene un vehículo por id', async () => {
    const res = await env.request(`/api/vehicles/${versa.id}`, { cookie: adminCookie })
    expect(vehicleSchema.parse(await res.json()).plates).toBe('ABC123D')
  })

  it('edita y reasigna el vehículo a otro cliente', async () => {
    const res = await env.request(`/api/vehicles/${versa.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: { ...data({ ...versa }), customerId: beto.id, color: 'Azul' },
    })
    expect(res.status).toBe(200)
    const edited = vehicleSchema.parse(await res.json())
    expect(edited).toMatchObject({ customer: { name: 'Beto Vehículos' }, color: 'Azul', plates: 'ABC123D' })
    expect((await search({ customerId: ana.id })).items.map((v) => v.id)).not.toContain(versa.id)
    expect((await search({ customerId: beto.id })).items.map((v) => v.id)).toContain(versa.id)
  })

  it('al editar, conservar sus propias placas no cuenta como duplicado', async () => {
    const res = await env.request(`/api/vehicles/${versa.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: data({ customerId: beto.id, plates: 'ABC123D', vin: '3N1CN7AD5KL812345' }),
    })
    expect(res.status).toBe(200)
  })

  it('404 para un vehículo que no existe', async () => {
    const id = '00000000-0000-4000-8000-00000000dead'
    expect((await env.request(`/api/vehicles/${id}`, { cookie: adminCookie })).status).toBe(404)
    const res = await env.request(`/api/vehicles/${id}`, { method: 'PUT', cookie: adminCookie, body: data() })
    expect(res.status).toBe(404)
  })

  describe('permisos', () => {
    it('401 sin sesión', async () => {
      expect((await env.request('/api/vehicles')).status).toBe(401)
    })

    it('el mecánico consulta pero no crea ni edita', async () => {
      expect((await env.request('/api/vehicles', { cookie: mechanicCookie })).status).toBe(200)
      const post = await env.request('/api/vehicles', { method: 'POST', cookie: mechanicCookie, body: data() })
      expect(post.status).toBe(403)
      const put = await env.request(`/api/vehicles/${versa.id}`, { method: 'PUT', cookie: mechanicCookie, body: data() })
      expect(put.status).toBe(403)
    })
  })
})

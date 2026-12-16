import { customerSchema, type Order, orderListSchema, orderSchema, vehicleSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let mechanicCookie: string

const reception = (extra: Record<string, unknown> = {}) => ({
  mileage: '85,300',
  fuelLevel: 'half',
  reason: 'Ruido al frenar',
  belongings: ['spare_tire', 'jack'],
  otherBelongings: '',
  damageNotes: 'Rayón en la puerta trasera izquierda',
  ...extra,
})

async function post(path: string, body: unknown, cookie = adminCookie) {
  const res = await env.request(path, { method: 'POST', cookie, body })
  expect(res.status).toBe(201)
  return res.json()
}

async function createUser(role: string, email: string) {
  await post('/api/users', { name: `Usuario ${role}`, email, password: 'secreto-123', role })
  return env.login(email, 'secreto-123')
}

async function createOrder(vehicleId: string, extra: Record<string, unknown> = {}, cookie = adminCookie) {
  return orderSchema.parse(await post('/api/orders', { vehicle: { mode: 'existing', id: vehicleId }, ...reception(extra) }, cookie))
}

async function search(params: Record<string, string>) {
  const res = await env.request(`/api/orders?${new URLSearchParams(params)}`, { cookie: adminCookie })
  expect(res.status).toBe(200)
  return orderListSchema.parse(await res.json())
}

const customerBody = (name: string, phone: string) => ({ name, phone, email: null, rfc: null, address: null, notes: null })
const vehicleBody = (customerId: string, make: string, model: string, plates: string | null) => ({
  customerId,
  plates,
  vin: null,
  make,
  model,
  year: 2019,
  color: null,
  engine: null,
  notes: null,
})

let ana: { id: string }
let beto: { id: string }
let versa: { id: string }
let aveo: { id: string }

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  receptionCookie = await createUser('reception', 'rec-orders@x.com')
  mechanicCookie = await createUser('mechanic', 'mec-orders@x.com')
  ana = customerSchema.parse(await post('/api/customers', customerBody('Ana Órdenes', '5533330000')))
  beto = customerSchema.parse(await post('/api/customers', customerBody('Beto Órdenes', '5544440000')))
  versa = vehicleSchema.parse(await post('/api/vehicles', vehicleBody(ana.id, 'Nissan', 'Versa', 'ORD111A')))
  aveo = vehicleSchema.parse(await post('/api/vehicles', vehicleBody(beto.id, 'Chevrolet', 'Aveo', 'ORD222B')))
})
afterAll(() => env.close())

describe('/api/orders', () => {
  let first: Order

  beforeAll(async () => {
    first = await createOrder(versa.id, {}, receptionCookie)
  })

  it('recibe el vehículo: estado reception, a nombre del dueño y con quién lo recibió', () => {
    expect(first).toMatchObject({
      status: 'reception',
      customerId: ana.id,
      customer: { id: ana.id, name: 'Ana Órdenes', phone: '5533330000' },
      vehicleId: versa.id,
      vehicle: { make: 'Nissan', model: 'Versa', year: 2019, plates: 'ORD111A' },
      mileage: 85300,
      fuelLevel: 'half',
      reason: 'Ruido al frenar',
      belongings: ['spare_tire', 'jack'],
      otherBelongings: null,
      damageNotes: 'Rayón en la puerta trasera izquierda',
      receivedBy: { name: 'Usuario reception' },
    })
    expect(first.number).toBeGreaterThan(0)
  })

  it('los folios son consecutivos, también con recepciones simultáneas', async () => {
    const orders = await Promise.all([1, 2, 3, 4, 5].map(() => createOrder(aveo.id, { reason: '', fuelLevel: null })))
    const numbers = orders.map((o) => o.number).sort((a, b) => a - b)
    expect(new Set(numbers).size).toBe(5)
    expect(numbers.at(-1)! - numbers[0]!).toBe(4)
    expect(numbers[0]).toBeGreaterThan(first.number)
  })

  it('un vehículo puede tener varias órdenes abiertas', async () => {
    const { items } = await search({ vehicleId: aveo.id })
    expect(items.length).toBeGreaterThanOrEqual(5)
    expect(items.every((o) => o.status === 'reception')).toBe(true)
  })

  it('la orden conserva al cliente aunque el vehículo cambie de dueño', async () => {
    const order = await createOrder(versa.id)
    const res = await env.request(`/api/vehicles/${versa.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: vehicleBody(beto.id, 'Nissan', 'Versa', 'ORD111A'),
    })
    expect(res.status).toBe(200)
    const after = orderSchema.parse(await (await env.request(`/api/orders/${order.id}`, { cookie: adminCookie })).json())
    expect(after.customer.name).toBe('Ana Órdenes')
    expect((await createOrder(versa.id)).customer.name).toBe('Beto Órdenes')
  })

  it('busca por folio, placas, vehículo o cliente', async () => {
    const byNumber = await search({ q: `OS-${String(first.number).padStart(6, '0')}` })
    expect(byNumber.items.map((o) => o.id)).toContain(first.id)
    expect((await search({ q: 'ord-222' })).items.every((o) => o.vehicle.plates === 'ORD222B')).toBe(true)
    expect((await search({ q: 'aveo' })).total).toBeGreaterThanOrEqual(5)
    expect((await search({ q: 'ana ordenes' })).items.map((o) => o.id)).toContain(first.id)
    expect((await search({ q: 'nada-coincide-xyz' })).total).toBe(0)
  })

  it('lista de la más reciente a la más antigua', async () => {
    const { items } = await search({})
    const numbers = items.map((o) => o.number)
    expect(numbers).toEqual([...numbers].sort((a, b) => b - a))
  })

  it('pagina con 20, 50 o 100 por página; otro valor usa 20', async () => {
    const all = await search({ perPage: '100' })
    expect(all.perPage).toBe(100)
    expect(all.total).toBeGreaterThan(1)

    const first = await search({ perPage: '20', page: '1' })
    expect(first.items.map((o) => o.id)).toEqual(all.items.slice(0, 20).map((o) => o.id))
    expect((await search({ perPage: '7' })).perPage).toBe(20)

    // Por cliente también pagina (antes traía todo su historial).
    const customerId = all.items[0]!.customer.id
    const byCustomer = await search({ customerId, perPage: '20' })
    expect(byCustomer.perPage).toBe(20)
    expect(byCustomer.items.every((o) => o.customer.id === customerId)).toBe(true)
  })

  it('corrige los datos de recepción', async () => {
    const res = await env.request(`/api/orders/${first.id}`, {
      method: 'PUT',
      cookie: receptionCookie,
      body: reception({ mileage: 85310, fuelLevel: 'full', reason: '', otherBelongings: 'Silla de bebé' }),
    })
    expect(res.status).toBe(200)
    expect(orderSchema.parse(await res.json())).toMatchObject({
      id: first.id,
      number: first.number,
      mileage: 85310,
      fuelLevel: 'full',
      reason: null,
      otherBelongings: 'Silla de bebé',
    })
  })

  it('no edita una orden cerrada', async () => {
    const order = await createOrder(aveo.id)
    await env.db.execute(`update service_orders set status = 'delivered' where id = '${order.id}'`)
    const res = await env.request(`/api/orders/${order.id}`, { method: 'PUT', cookie: adminCookie, body: reception() })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'La orden ya está cerrada y no se puede editar' })
  })

  it('valida los datos y que el vehículo exista', async () => {
    const res = await env.request('/api/orders', {
      method: 'POST',
      cookie: adminCookie,
      body: { vehicle: { mode: 'existing', id: versa.id }, ...reception({ mileage: '', fuelLevel: 'medio' }) },
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { fields: Record<string, string[]> }
    expect(body.fields.mileage).toEqual(['El kilometraje es obligatorio'])
    expect(body.fields.fuelLevel).toBeDefined()

    const missing = await env.request('/api/orders', {
      method: 'POST',
      cookie: adminCookie,
      body: { vehicle: { mode: 'existing', id: '00000000-0000-4000-8000-00000000dead' }, ...reception() },
    })
    expect(missing.status).toBe(400)
    expect(await missing.json()).toEqual({
      error: 'Vehículo no encontrado',
      fields: { vehicle: ['Vehículo no encontrado'] },
    })
  })

  describe('alta del vehículo (y su dueño) al recibirlo', () => {
    const newVehicle = (owner: object, extra: object = {}) => ({
      mode: 'new',
      data: { plates: null, vin: null, make: 'Mazda', model: '3', year: 2021, color: null, engine: null, notes: null, owner, ...extra },
    })
    const newCustomer = (name: string) => ({
      mode: 'new',
      data: { name, phone: '55 9988 7766', email: '', rfc: '', address: 'Calle 1', notes: '' },
    })
    const send = (vehicle: object) =>
      env.request('/api/orders', { method: 'POST', cookie: receptionCookie, body: { vehicle, ...reception() } })
    const customersNamed = async (q: string) =>
      ((await (await env.request(`/api/customers?q=${encodeURIComponent(q)}`, { cookie: adminCookie })).json()) as {
        total: number
      }).total

    it('vehículo nuevo de un cliente registrado', async () => {
      const res = await send(newVehicle({ mode: 'existing', id: ana.id }, { plates: 'new-001' }))
      expect(res.status).toBe(201)
      const order = orderSchema.parse(await res.json())
      expect(order).toMatchObject({ customer: { id: ana.id }, vehicle: { make: 'Mazda', plates: 'NEW001' } })
      const vehicle = await env.request(`/api/vehicles/${order.vehicleId}`, { cookie: adminCookie })
      expect(vehicleSchema.parse(await vehicle.json()).customerId).toBe(ana.id)
    })

    it('vehículo y cliente nuevos, con todos los datos del cliente', async () => {
      const res = await send(newVehicle(newCustomer('Carla Nueva Recepción'), { plates: 'NEW002' }))
      expect(res.status).toBe(201)
      const order = orderSchema.parse(await res.json())
      expect(order.customer).toMatchObject({ name: 'Carla Nueva Recepción', phone: '5599887766' })
      const customer = await env.request(`/api/customers/${order.customerId}`, { cookie: adminCookie })
      expect(customerSchema.parse(await customer.json()).address).toBe('Calle 1')
    })

    it('si algo falla no queda nada a medias (placas duplicadas: ni cliente ni vehículo)', async () => {
      const res = await send(newVehicle(newCustomer('Daniel Rollback'), { plates: 'ORD111A' }))
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({
        error: 'Ya existe un vehículo con esas placas',
        fields: { 'vehicle.data.plates': ['Ya existe un vehículo con esas placas'] },
      })
      expect(await customersNamed('Daniel Rollback')).toBe(0)
    })

    it('errores de validación con la ruta del campo', async () => {
      const res = await send(newVehicle({ mode: 'new', data: { name: 'X', phone: '1' } }, { make: '' }))
      expect(res.status).toBe(400)
      const { fields } = (await res.json()) as { fields: Record<string, string[]> }
      expect(Object.keys(fields).sort()).toEqual(
        expect.arrayContaining(['vehicle.data.make', 'vehicle.data.owner.data.name', 'vehicle.data.owner.data.phone']),
      )
    })

    it('dueño registrado que no existe', async () => {
      const res = await send(newVehicle({ mode: 'existing', id: '00000000-0000-4000-8000-00000000dead' }))
      expect(res.status).toBe(400)
      expect(((await res.json()) as { fields: object }).fields).toEqual({
        'vehicle.data.owner.id': ['Cliente no encontrado'],
      })
    })
  })

  it('404 si la orden no existe', async () => {
    const res = await env.request('/api/orders/00000000-0000-4000-8000-00000000dead', { cookie: adminCookie })
    expect(res.status).toBe(404)
  })

  it('el mecánico no tiene acceso; sin sesión, 401', async () => {
    expect((await env.request('/api/orders', { cookie: mechanicCookie })).status).toBe(403)
    expect((await env.request(`/api/orders/${first.id}`, { cookie: mechanicCookie })).status).toBe(403)
    const create = await env.request('/api/orders', {
      method: 'POST',
      cookie: mechanicCookie,
      body: { vehicle: { mode: 'existing', id: versa.id }, ...reception() },
    })
    expect(create.status).toBe(403)
    expect((await env.request('/api/orders')).status).toBe(401)
  })
})

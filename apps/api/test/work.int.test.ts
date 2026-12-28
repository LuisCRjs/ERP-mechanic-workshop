import { customerSchema, orderDetailSchema, orderHistorySchema, orderSchema, userSchema, vehicleSchema, workOrderDetailSchema, workOrderSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let vehicleId: string
let partId: string
type Mechanic = { id: string; name: string; cookie: string }
let ana: Mechanic
let beto: Mechanic

const call = (method: string, path: string, body?: unknown, cookie = admin) => env.request(path, { method, cookie, body })

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

async function createMechanic(name: string, email: string): Promise<Mechanic> {
  const user = await json(
    await call('POST', '/api/users', { name, email, password: 'secreto-123', role: 'mechanic' }),
    201,
    userSchema,
  )
  return { id: user.id, name, cookie: await env.login(email, 'secreto-123') }
}

async function newOrder(mechanic: Mechanic | null = ana) {
  const order = await json(
    await call('POST', '/api/orders', {
      vehicle: { mode: 'existing', id: vehicleId },
      mileage: '10,000',
      fuelLevel: null,
      reason: 'Servicio preventivo',
      belongings: [],
      otherBelongings: null,
      damageNotes: null,
    }),
    201,
    orderSchema,
  )
  if (mechanic) await assign(order.id, mechanic.id)
  return order.id
}

const assign = async (id: string, mechanicId: string | null) =>
  json(await call('PUT', `/api/orders/${id}/mechanic`, { mechanicId }), 200, orderDetailSchema)
const move = (id: string, from: string, to: string, cookie = ana.cookie, base = 'work') =>
  call('POST', `/api/${base}/${id}/status`, { from, to, reason: null }, cookie)

beforeAll(async () => {
  env = await createTestEnv()
  admin = await env.login(ADMIN.email, ADMIN.password)
  ana = await createMechanic('Ana Mecánica', 'ana-work@x.com')
  beto = await createMechanic('Beto Mecánico', 'beto-work@x.com')
  partId = await env.createPart(admin, { name: 'Filtro de aceite', lastCost: '77.77' })
  const customer = await json(
    await call('POST', '/api/customers', { name: 'Cliente Trabajo', phone: '5512312312', email: null, rfc: null, address: null, notes: null }),
    201,
    customerSchema,
  )
  const vehicle = await json(
    await call('POST', '/api/vehicles', {
      customerId: customer.id,
      plates: 'WRK123A',
      vin: null,
      make: 'Nissan',
      model: 'Versa',
      year: 2020,
      color: 'Rojo',
      engine: '1.6',
      notes: null,
    }),
    201,
    vehicleSchema,
  )
  vehicleId = vehicle.id
})
afterAll(() => env.close())

describe('asignación', () => {
  it('lista mecánicos activos, asigna, reasigna y quita; queda en el historial', async () => {
    const list = (await (await call('GET', '/api/orders/mechanics')).json()) as { id: string }[]
    expect(list.map((m) => m.id)).toEqual(expect.arrayContaining([ana.id, beto.id]))

    const id = await newOrder(null)
    expect((await assign(id, ana.id)).mechanic).toEqual({ id: ana.id, name: ana.name })
    await assign(id, beto.id)
    expect((await assign(id, null)).mechanic).toBeNull()
    const events = await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)
    expect(events.filter((e) => e.action === 'mechanic_assigned').map((e) => e.data)).toEqual([
      { from: null, to: ana.name },
      { from: ana.name, to: beto.name },
      { from: beto.name, to: null },
    ])
  })

  it('no asigna a quien no es mecánico', async () => {
    const id = await newOrder(null)
    const me = (await (await call('GET', '/api/users')).json()) as { id: string; role: string }[]
    const res = await call('PUT', `/api/orders/${id}/mechanic`, { mechanicId: me.find((u) => u.role === 'admin')!.id })
    expect(res.status).toBe(400)
  })
})

describe('vista del mecánico', () => {
  it('solo ve y toca sus órdenes', async () => {
    const mine = await newOrder(ana)
    const other = await newOrder(beto)
    const unassigned = await newOrder(null)
    const ids = (await json(await call('GET', '/api/work', undefined, ana.cookie), 200, workOrderSchema.array())).map((o) => o.id)
    expect(ids).toContain(mine)
    expect(ids).not.toContain(other)
    expect(ids).not.toContain(unassigned)
    for (const id of [other, unassigned]) {
      expect((await call('GET', `/api/work/${id}`, undefined, ana.cookie)).status).toBe(404)
      expect((await call('PUT', `/api/work/${id}/diagnosis`, { diagnosis: 'x' }, ana.cookie)).status).toBe(404)
      expect((await call('POST', `/api/work/${id}/notes`, { text: 'x' }, ana.cookie)).status).toBe(404)
      expect((await move(id, 'reception', 'diagnosis')).status).toBe(404)
    }
    // Al reasignarla deja de verla.
    await assign(mine, beto.id)
    expect((await call('GET', `/api/work/${mine}`, undefined, ana.cookie)).status).toBe(404)
  })

  it('no entra a las rutas del mostrador ni recibe precios', async () => {
    const id = await newOrder()
    const add = await call('POST', `/api/orders/${id}/items`, {
      kind: 'part',
      partId,
      serviceId: null,
      laborMode: null,
      description: 'Filtro de aceite',
      quantity: '1',
      unitPrice: '432.10',
      discountPercent: '0',
    })
    expect(add.status, await add.clone().text()).toBe(201)
    expect((await call('GET', `/api/orders/${id}`, undefined, ana.cookie)).status).toBe(403)
    expect((await call('PUT', `/api/orders/${id}/mechanic`, { mechanicId: null }, ana.cookie)).status).toBe(403)
    expect((await call('GET', '/api/work')).status).toBe(403)

    const text = await (await call('GET', `/api/work/${id}`, undefined, ana.cookie)).text()
    expect(text).toContain('Filtro de aceite')
    expect(text).not.toMatch(/432|501\.24|unitPrice|total|balance|5512312312/)
  })

  it('lleva la orden de recepción a terminada; aprobar es del mostrador', async () => {
    const id = await newOrder()
    expect((await move(id, 'reception', 'approved')).status).toBe(403)
    await json(await move(id, 'reception', 'diagnosis'), 200, workOrderDetailSchema)
    // Sin diagnóstico no se manda a cotizar.
    expect((await move(id, 'diagnosis', 'quote')).status).toBe(400)
    await json(
      await call('PUT', `/api/work/${id}/diagnosis`, { diagnosis: 'Revisión: balatas al 20%' }, ana.cookie),
      200,
      workOrderDetailSchema,
    )
    await json(await move(id, 'diagnosis', 'quote'), 200, workOrderDetailSchema)
    expect((await move(id, 'quote', 'approved')).status).toBe(403)
    await json(await move(id, 'quote', 'approved', admin, 'orders'), 200, orderDetailSchema)
    await json(await move(id, 'approved', 'in_progress'), 200, workOrderDetailSchema)
    const noted = await json(
      await call('POST', `/api/work/${id}/notes`, { text: 'Balatas cambiadas' }, ana.cookie),
      201,
      workOrderDetailSchema,
    )
    expect(noted.notes).toMatchObject([{ text: 'Balatas cambiadas', author: { name: ana.name } }])
    expect((await json(await move(id, 'in_progress', 'finished'), 200, workOrderDetailSchema)).status).toBe('finished')
    expect((await move(id, 'finished', 'delivered')).status).toBe(403)
    expect((await move(id, 'finished', 'in_progress')).status).toBe(403)

    // El mostrador ve lo que escribió.
    const order = await json(await call('GET', `/api/orders/${id}`), 200, orderDetailSchema)
    expect(order).toMatchObject({ diagnosis: 'Revisión: balatas al 20%', mechanic: { name: ana.name } })
    expect(order.notes).toHaveLength(1)

    await json(await move(id, 'finished', 'delivered', admin, 'orders'), 200, orderDetailSchema)
    expect((await call('POST', `/api/work/${id}/notes`, { text: 'Tarde' }, ana.cookie)).status).toBe(409)
    const open = await json(await call('GET', '/api/work', undefined, ana.cookie), 200, workOrderSchema.array())
    expect(open.map((o) => o.id)).not.toContain(id)
  })
})

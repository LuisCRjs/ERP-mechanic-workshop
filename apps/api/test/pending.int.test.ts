import { customerSchema, orderDetailSchema, orderHistorySchema, orderSchema, vehicleSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let rosa: string
let caro: string
let mechanic: string
let vehicleId: string

const call = (method: string, path: string, body?: unknown, cookie = admin) => env.request(path, { method, cookie, body })
async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}
async function user(name: string, role: string, email: string) {
  expect((await call('POST', '/api/users', { name, email, password: 'secreto-123', role })).status).toBe(201)
  return env.login(email, 'secreto-123')
}
const move = async (id: string, from: string, to: string) =>
  json(await call('POST', `/api/orders/${id}/status`, { from, to, reason: null }), 200, orderDetailSchema)
const sent = (id: string, value: boolean) => call('PUT', `/api/orders/${id}/quote-sent`, { sent: value }, rosa)
const take = (id: string, value: boolean, cookie = rosa) => call('PUT', `/api/orders/${id}/take`, { take: value }, cookie)
const find = async (id: string) =>
  (await json(await call('GET', '/api/orders/pending', undefined, rosa), 200, orderSchema.array())).find((o) => o.id === id)

async function newOrder() {
  const o = await json(
    await call('POST', '/api/orders', {
      vehicle: { mode: 'existing', id: vehicleId },
      mileage: '1000',
      fuelLevel: null,
      reason: null,
      belongings: [],
      otherBelongings: null,
      damageNotes: null,
    }),
    201,
    orderSchema,
  )
  return o.id
}

beforeAll(async () => {
  env = await createTestEnv()
  admin = await env.login(ADMIN.email, ADMIN.password)
  rosa = await user('Rosa', 'reception', 'rosa-pend@x.com')
  caro = await user('Caro', 'cashier', 'caro-pend@x.com')
  mechanic = await user('Memo', 'mechanic', 'memo-pend@x.com')
  const c = await json(
    await call('POST', '/api/customers', { name: 'Cliente Pend', phone: '5512312399', email: null, rfc: null, address: null, notes: null }),
    201,
    customerSchema,
  )
  const v = await json(
    await call('POST', '/api/vehicles', { customerId: c.id, plates: 'PND123A', vin: null, make: 'Nissan', model: 'March', year: 2020, color: null, engine: null, notes: null }),
    201,
    vehicleSchema,
  )
  vehicleId = v.id
})
afterAll(() => env.close())

describe('pendientes del mostrador', () => {
  it('recorre las listas: por cotizar, enviada, y lista para entregar', async () => {
    const id = await newOrder()
    // Recién recibida, espera que se le asigne mecánico.
    expect(await find(id)).toMatchObject({ status: 'reception', mechanic: null })
    await take(id, true)
    const [memo] = (await (await call('GET', '/api/orders/mechanics')).json()) as { id: string }[]
    const assigned = await json(await call('PUT', `/api/orders/${id}/mechanic`, { mechanicId: memo!.id }), 200, orderDetailSchema)
    expect(assigned.takenBy).toBeNull()
    expect(await find(id)).toBeUndefined()
    expect((await take(id, true)).status).toBe(409)
    expect((await sent(id, true)).status).toBe(409)
    await move(id, 'reception', 'quote')
    expect(await find(id)).toMatchObject({ status: 'quote', quoteSentAt: null })
    // Sin partidas no hay qué enviar.
    expect((await sent(id, true)).status).toBe(400)
    await json(
      await call('POST', `/api/orders/${id}/items`, {
        kind: 'labor', partId: null, serviceId: null, laborMode: 'fixed', description: 'Afinación', quantity: '1', unitPrice: '100', discountPercent: '0',
      }),
      201,
      orderDetailSchema,
    )
    await take(id, true)
    const marked = await json(await sent(id, true), 200, orderDetailSchema)
    expect(marked.quoteSentAt).toBeInstanceOf(Date)
    // Al cambiar de lista queda sin quien la atienda.
    expect(marked.takenBy).toBeNull()
    expect((await json(await sent(id, false), 200, orderDetailSchema)).quoteSentAt).toBeNull()
    await sent(id, true)
    const approved = await move(id, 'quote', 'approved')
    expect(approved.quoteSentAt).toBeNull()
    expect(await find(id)).toBeUndefined()
    await move(id, 'approved', 'finished')
    expect(await find(id)).toMatchObject({ status: 'finished' })
    const actions = (await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)).map((e) => e.action)
    expect(actions.filter((a) => a === 'quote_sent')).toHaveLength(3)
    expect(actions).toContain('pending_taken')
  })

  it('una persona la toma; otra no puede quitársela, el Administrador sí la suelta', async () => {
    const id = await newOrder()
    await move(id, 'reception', 'quote')
    expect((await json(await take(id, true), 200, orderDetailSchema)).takenBy).toMatchObject({ name: 'Rosa' })
    const res = await take(id, true, caro)
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'Ya la atiende Rosa' })
    expect((await take(id, false, caro)).status).toBe(409)
    expect((await json(await take(id, false, admin), 200, orderDetailSchema)).takenBy).toBeNull()
    expect((await json(await take(id, true, caro), 200, orderDetailSchema)).takenBy).toMatchObject({ name: 'Caro' })
  })

  it('si dos la toman a la vez, solo una se la queda', async () => {
    const id = await newOrder()
    await move(id, 'reception', 'quote')
    const statuses = (await Promise.all([take(id, true, rosa), take(id, true, caro)])).map((r) => r.status)
    expect(statuses.sort()).toEqual([200, 409])
  })

  it('el mecánico no entra', async () => {
    expect((await call('GET', '/api/orders/pending', undefined, mechanic)).status).toBe(403)
  })
})

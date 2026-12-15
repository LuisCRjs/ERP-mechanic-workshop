import { customerSchema, orderDetailSchema, orderHistorySchema, orderSchema, vehicleSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let cashierCookie: string
let mechanicCookie: string
let vehicleId: string
let partId: string

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

const call = (method: string, path: string, body?: unknown, cookie = adminCookie) =>
  env.request(path, { method, cookie, body })

async function createUser(role: string, email: string) {
  const res = await call('POST', '/api/users', { name: `Usuario ${role}`, email, password: 'secreto-123', role })
  expect(res.status).toBe(201)
  return env.login(email, 'secreto-123')
}

const reception = {
  mileage: '45,000',
  fuelLevel: null,
  reason: 'Ruido al frenar',
  belongings: ['jack'],
  otherBelongings: null,
  damageNotes: null,
}

async function newOrder(cookie = receptionCookie) {
  const order = await json(
    await call('POST', '/api/orders', { vehicle: { mode: 'existing', id: vehicleId }, ...reception }, cookie),
    201,
    orderSchema,
  )
  return order.id
}

const move = (id: string, from: string, to: string, reason: string | null = null, cookie = receptionCookie) =>
  call('POST', `/api/orders/${id}/status`, { from, to, reason }, cookie)

const history = async (id: string, cookie = adminCookie) =>
  json(await call('GET', `/api/orders/${id}/history`, undefined, cookie), 200, orderHistorySchema)

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  partId = await env.createPart(adminCookie, { name: 'Filtro' })
  receptionCookie = await createUser('reception', 'rec-status@x.com')
  cashierCookie = await createUser('cashier', 'caja-status@x.com')
  mechanicCookie = await createUser('mechanic', 'mec-status@x.com')
  const customer = await json(
    await call('POST', '/api/customers', {
      name: 'Beto Estados',
      phone: '5599887766',
      email: null,
      rfc: null,
      address: null,
      notes: null,
    }),
    201,
    customerSchema,
  )
  const vehicle = await json(
    await call('POST', '/api/vehicles', {
      customerId: customer.id,
      plates: 'EST123A',
      vin: null,
      make: 'Toyota',
      model: 'Corolla',
      year: 2018,
      color: null,
      engine: null,
      notes: null,
    }),
    201,
    vehicleSchema,
  )
  vehicleId = vehicle.id
})
afterAll(() => env.close())

describe('flujo de estados', () => {
  it('avanza un paso, salta pasos y regresa uno', async () => {
    const id = await newOrder()
    const diag = await json(await move(id, 'reception', 'diagnosis'), 200, orderDetailSchema)
    expect(diag.status).toBe('diagnosis')
    // Trabajo sencillo: de diagnóstico directo a en proceso.
    expect((await json(await move(id, 'diagnosis', 'in_progress', null, cashierCookie), 200, orderDetailSchema)).status).toBe('in_progress')
    // Regresar un paso sí; dos, no.
    expect((await move(id, 'in_progress', 'quote')).status).toBe(409)
    expect((await json(await move(id, 'in_progress', 'approved', 'Faltó autorizar una pieza'), 200, orderDetailSchema)).status).toBe('approved')
  })

  it('rechaza el cambio si la orden ya no está en el estado que se veía', async () => {
    const id = await newOrder()
    await json(await move(id, 'reception', 'diagnosis'), 200, orderDetailSchema)
    const res = await move(id, 'reception', 'quote')
    expect(res.status).toBe(409)
    expect(((await res.json()) as { error: string }).error).toMatch(/ya está en Diagnóstico/)
  })

  it('el mecánico no puede mover órdenes', async () => {
    const id = await newOrder()
    expect((await move(id, 'reception', 'diagnosis', null, mechanicCookie)).status).toBe(403)
    expect((await call('GET', `/api/orders/${id}/history`, undefined, mechanicCookie)).status).toBe(403)
  })

  it('entregada cierra la orden; solo el admin la reabre, con motivo, y vuelve a terminada', async () => {
    const id = await newOrder()
    await json(await move(id, 'reception', 'finished'), 200, orderDetailSchema)
    await json(await move(id, 'finished', 'delivered'), 200, orderDetailSchema)

    expect((await call('PUT', `/api/orders/${id}`, reception)).status).toBe(409)
    expect((await move(id, 'delivered', 'cancelled', 'No')).status).toBe(409)
    expect((await move(id, 'delivered', 'finished', 'Se entregó por error')).status).toBe(403)

    const noReason = await move(id, 'delivered', 'finished', null, adminCookie)
    expect(noReason.status).toBe(400)
    expect(await noReason.json()).toMatchObject({ fields: { reason: ['Escribe el motivo'] } })

    const reopened = await json(await move(id, 'delivered', 'finished', 'Se entregó por error', adminCookie), 200, orderDetailSchema)
    expect(reopened.status).toBe('finished')
  })

  it('cancelar pide motivo, lo guarda y al reabrir vuelve al estado anterior', async () => {
    const id = await newOrder()
    await json(await move(id, 'reception', 'quote'), 200, orderDetailSchema)
    expect((await move(id, 'quote', 'cancelled', '   ')).status).toBe(400)

    const cancelled = await json(await move(id, 'quote', 'cancelled', 'El cliente no aceptó', cashierCookie), 200, orderDetailSchema)
    expect(cancelled).toMatchObject({ status: 'cancelled', statusBeforeCancel: 'quote', cancelReason: 'El cliente no aceptó' })

    // Cerrada: ni partidas ni otro cambio de estado.
    const item = { kind: 'part', laborMode: null, partId, description: 'Filtro', quantity: '1', unitPrice: '100', discountPercent: '0' }
    expect((await call('POST', `/api/orders/${id}/items`, item)).status).toBe(409)
    expect((await move(id, 'cancelled', 'approved', 'x', adminCookie)).status).toBe(409)

    const reopened = await json(await move(id, 'cancelled', 'quote', 'Sí lo aceptó', adminCookie), 200, orderDetailSchema)
    expect(reopened).toMatchObject({ status: 'quote', statusBeforeCancel: null, cancelReason: null })
  })
})

describe('bitácora', () => {
  it('registra la recepción, sus cambios, partidas, descuento y estados, con quién y cuándo', async () => {
    const id = await newOrder()
    // Editar sin cambiar nada no deja evento.
    await json(await call('PUT', `/api/orders/${id}`, reception, receptionCookie), 200, orderDetailSchema)
    await json(
      await call('PUT', `/api/orders/${id}`, { ...reception, mileage: '46000', belongings: [] }, receptionCookie),
      200,
      orderDetailSchema,
    )
    const part = { kind: 'part', laborMode: null, partId, description: 'Balatas', quantity: '2', unitPrice: '350', discountPercent: '0' }
    const withItem = await json(await call('POST', `/api/orders/${id}/items`, part), 201, orderDetailSchema)
    const itemId = withItem.quote.items[0]!.id
    await json(await call('PUT', `/api/orders/${id}/items/${itemId}`, { ...part, unitPrice: '400' }), 200, orderDetailSchema)
    await json(await call('PUT', `/api/orders/${id}/discount`, { type: 'percent', value: '5' }), 200, orderDetailSchema)
    await json(await call('DELETE', `/api/orders/${id}/items/${itemId}`), 200, orderDetailSchema)
    await json(await move(id, 'reception', 'diagnosis', 'Se revisa mañana', cashierCookie), 200, orderDetailSchema)

    const events = await history(id, receptionCookie)
    expect(events.map((e) => e.action)).toEqual([
      'created',
      'reception_updated',
      'item_added',
      'item_updated',
      'discount_changed',
      'item_removed',
      'status_changed',
    ])
    expect(events[0]!.actor.name).toBe('Usuario reception')
    expect(events[1]).toMatchObject({
      data: { changes: { mileage: { from: 45000, to: 46000 }, belongings: { from: ['jack'], to: [] } } },
    })
    expect(events[3]).toMatchObject({
      data: { item: { description: 'Balatas', unitPrice: '400.00' }, changes: { unitPrice: { from: '350.00', to: '400.00' } } },
    })
    expect(events[4]).toMatchObject({ data: { from: { type: 'none' }, to: { type: 'percent', value: '5.00' } } })
    expect(events[6]).toMatchObject({
      actor: { name: 'Usuario cashier' },
      data: { from: 'reception', to: 'diagnosis', reason: 'Se revisa mañana' },
    })
  })

  it('si el cambio falla, no queda evento', async () => {
    const id = await newOrder()
    expect((await move(id, 'reception', 'reception')).status).toBe(409)
    expect((await history(id)).map((e) => e.action)).toEqual(['created'])
  })

  it('historial de una orden que no existe: 404', async () => {
    expect((await call('GET', '/api/orders/00000000-0000-4000-8000-00000000dead/history')).status).toBe(404)
  })
})

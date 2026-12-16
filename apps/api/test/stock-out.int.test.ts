import {
  customerSchema,
  DEFAULT_WORKSHOP_ID,
  orderDetailSchema,
  orderHistorySchema,
  orderSchema,
  orderStockLineSchema,
  partSchema,
  stockMovementListSchema,
  vehiclePartSchema,
  vehicleSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

/*
 * Slice 8: las refacciones salen del almacén al terminar la orden, se reponen
 * si regresa a en proceso y, al cancelar una terminada, regresan solo las que
 * se indiquen. Con la orden terminada la cotización queda bloqueada.
 */

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let customerId: string
let vehicleId: string
let modelId: string
let bujia: string
let balata: string

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

const call = (method: string, path: string, body?: unknown, cookie = adminCookie) =>
  env.request(path, { method, cookie, body })

const move = (id: string, from: string, to: string, extra: Record<string, unknown> = {}, cookie = receptionCookie) =>
  call('POST', `/api/orders/${id}/status`, { from, to, reason: null, ...extra }, cookie)

const stockOf = async (partId: string) => (await json(await call('GET', `/api/inventory/parts/${partId}`), 200, partSchema)).stock

const orderStock = async (id: string) =>
  json(await call('GET', `/api/orders/${id}/stock`, undefined, receptionCookie), 200, orderStockLineSchema.array())

const partItem = (partId: string, quantity: string, description = 'Refacción') => ({
  kind: 'part',
  laborMode: null,
  partId,
  serviceId: null,
  description,
  quantity,
  unitPrice: '100',
  discountPercent: '0',
})

/** Orden del vehículo con las partidas dadas, ya en `in_progress`. */
async function orderInProgress(items: ReturnType<typeof partItem>[], vehicle = vehicleId) {
  const order = await json(
    await call(
      'POST',
      '/api/orders',
      { vehicle: { mode: 'existing', id: vehicle }, mileage: '1000', fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null },
      receptionCookie,
    ),
    201,
    orderSchema,
  )
  let detail
  for (const item of items) detail = await json(await call('POST', `/api/orders/${order.id}/items`, item, receptionCookie), 201, orderDetailSchema)
  await json(await move(order.id, 'reception', 'in_progress'), 200, orderDetailSchema)
  return { id: order.id, items: detail?.quote.items ?? [] }
}

async function newVehicle(plates: string, year: number) {
  const v = await json(
    await call('POST', '/api/vehicles', {
      customerId,
      plates,
      vin: null,
      make: 'Chevrolet',
      model: 'Aveo',
      year,
      color: null,
      engine: null,
      notes: null,
    }),
    201,
    vehicleSchema,
  )
  return v
}

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  const res = await call('POST', '/api/users', { name: 'Recepción Salidas', email: 'rec-salidas@x.com', password: 'secreto-123', role: 'reception' })
  expect(res.status).toBe(201)
  receptionCookie = await env.login('rec-salidas@x.com', 'secreto-123')
  bujia = await env.createPart(adminCookie, { name: 'Bujía salidas', lastCost: '50', initialStock: '10' })
  balata = await env.createPart(adminCookie, { name: 'Balata salidas', lastCost: '200', initialStock: '1' })
  const customer = await json(
    await call('POST', '/api/customers', { name: 'Cliente Salidas', phone: '5512340000', email: null, rfc: null, address: null, notes: null }),
    201,
    customerSchema,
  )
  customerId = customer.id
  const v = await newVehicle('SAL001A', 2010)
  vehicleId = v.id
  modelId = v.modelId
})
afterAll(() => env.close())

describe('salida al terminar', () => {
  it('sale al terminar; la existencia puede quedar negativa; el saldo cuadra con el libro', async () => {
    const { id } = await orderInProgress([partItem(bujia, '4', 'Bujías'), partItem(balata, '2', 'Balatas')])
    expect((await orderStock(id)).map((l) => [l.description, l.quantity, l.issued])).toEqual([
      ['Bujías', '4.00', '0.000'],
      ['Balatas', '2.00', '0.000'],
    ])

    await json(await move(id, 'in_progress', 'finished'), 200, orderDetailSchema)
    expect(await stockOf(bujia)).toBe('6.000')
    expect(await stockOf(balata)).toBe('-1.000')
    expect((await orderStock(id)).map((l) => l.issued)).toEqual(['4.000', '2.000'])

    // Entregar (a crédito: no se ha cobrado) y reabrir (entregada → terminada) no mueve el almacén.
    await json(await move(id, 'finished', 'delivered', { reason: 'A crédito' }, adminCookie), 200, orderDetailSchema)
    await json(await move(id, 'delivered', 'finished', { reason: 'Se entregó por error' }, adminCookie), 200, orderDetailSchema)
    expect(await stockOf(bujia)).toBe('6.000')

    // El movimiento lleva el folio de la orden y el costo del momento.
    const movements = await json(await call('GET', `/api/inventory/parts/${bujia}/movements`), 200, stockMovementListSchema)
    expect(movements.items[0]).toMatchObject({ type: 'order_out', quantity: '-4.000', unitCost: '50.0000', order: { id } })

    // La bitácora de la orden registra lo que salió.
    const events = await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)
    const finished = events.find((e) => e.action === 'status_changed' && e.data.to === 'finished')
    expect(finished?.action === 'status_changed' && finished.data.stock?.out).toEqual([
      { description: 'Bujías', quantity: '4.000' },
      { description: 'Balatas', quantity: '2.000' },
    ])
    // Otros archivos de prueba escriben a la vez: solo se revisan las refacciones de este.
    const unbalanced = await env.inventory.unbalancedParts({ workshopId: DEFAULT_WORKSHOP_ID })
    expect(unbalanced.filter((p) => p === bujia || p === balata)).toEqual([])
  })

  it('saltar a entregada también saca las piezas', async () => {
    const { id } = await orderInProgress([partItem(bujia, '1')])
    const before = Number(await stockOf(bujia))
    await json(await move(id, 'in_progress', 'delivered', { reason: 'A crédito' }, adminCookie), 200, orderDetailSchema)
    expect(Number(await stockOf(bujia))).toBe(before - 1)
  })

  it('terminada: la cotización se bloquea; al regresar a en proceso se reponen las piezas', async () => {
    const { id, items } = await orderInProgress([partItem(bujia, '2')])
    const before = await stockOf(bujia)
    await json(await move(id, 'in_progress', 'finished'), 200, orderDetailSchema)

    const add = await call('POST', `/api/orders/${id}/items`, partItem(bujia, '1'), receptionCookie)
    expect(add.status).toBe(409)
    expect(((await add.json()) as { error: string }).error).toMatch(/En proceso/)
    expect((await call('PUT', `/api/orders/${id}/items/${items[0]!.id}`, partItem(bujia, '3'), receptionCookie)).status).toBe(409)
    expect((await call('DELETE', `/api/orders/${id}/items/${items[0]!.id}`, undefined, receptionCookie)).status).toBe(409)
    expect((await call('PUT', `/api/orders/${id}/discount`, { type: 'percent', value: '5' }, receptionCookie)).status).toBe(409)

    await json(await move(id, 'finished', 'in_progress'), 200, orderDetailSchema)
    expect(await stockOf(bujia)).toBe(before)
    // Se cambia la cantidad y al volver a terminar sale lo nuevo.
    await json(await call('PUT', `/api/orders/${id}/items/${items[0]!.id}`, partItem(bujia, '3'), receptionCookie), 200, orderDetailSchema)
    await json(await move(id, 'in_progress', 'finished'), 200, orderDetailSchema)
    expect(Number(await stockOf(bujia))).toBe(Number(before) - 3)

    const movements = await json(await call('GET', `/api/inventory/parts/${bujia}/movements`), 200, stockMovementListSchema)
    expect(movements.items.slice(0, 3).map((m) => [m.type, m.quantity])).toEqual([
      ['order_out', '-3.000'],
      ['order_return', '2.000'],
      ['order_out', '-2.000'],
    ])
  })
})

describe('cancelar una terminada', () => {
  it('pide indicar qué piezas regresan; las demás se quedan como salida; al reabrir vuelven a salir', async () => {
    const { id, items } = await orderInProgress([partItem(bujia, '4', 'Bujías'), partItem(balata, '1', 'Bomba')])
    await json(await move(id, 'in_progress', 'finished'), 200, orderDetailSchema)
    const [bujias, bomba] = [await stockOf(bujia), await stockOf(balata)]

    // Sin decir qué regresa, no se cancela.
    expect((await move(id, 'finished', 'cancelled', { reason: 'No pagó' })).status).toBe(400)
    // Una partida sin salida no se puede regresar.
    const bad = await move(id, 'finished', 'cancelled', { reason: 'No pagó', returnItemIds: ['00000000-0000-4000-8000-00000000dead'] })
    expect(bad.status).toBe(400)

    // Las bujías regresan; la bomba ya quedó instalada.
    const bujiasItem = items.find((i) => i.description === 'Bujías')!
    await json(await move(id, 'finished', 'cancelled', { reason: 'No pagó', returnItemIds: [bujiasItem.id] }), 200, orderDetailSchema)
    expect(Number(await stockOf(bujia))).toBe(Number(bujias) + 4)
    expect(await stockOf(balata)).toBe(bomba)
    expect((await orderStock(id)).map((l) => [l.description, l.issued])).toEqual([
      ['Bujías', '0.000'],
      ['Bomba', '1.000'],
    ])

    // Reabrir vuelve a terminada: solo salen otra vez las bujías.
    await json(await move(id, 'cancelled', 'finished', { reason: 'Sí pagó' }, adminCookie), 200, orderDetailSchema)
    expect(await stockOf(bujia)).toBe(bujias)
    expect(await stockOf(balata)).toBe(bomba)
  })

  it('cancelar antes de terminar no mueve el almacén', async () => {
    const { id } = await orderInProgress([partItem(bujia, '1')])
    const before = await stockOf(bujia)
    await json(await move(id, 'in_progress', 'cancelled', { reason: 'Ya no quiso' }), 200, orderDetailSchema)
    expect(await stockOf(bujia)).toBe(before)
  })
})

describe('usadas en este modelo', () => {
  it('lo que salió en órdenes terminadas de otro vehículo del mismo modelo aparece para este', async () => {
    const otro = await newVehicle('SAL002A', 2012)
    const filtro = await env.createPart(adminCookie, { name: 'Filtro Aveo usado' })
    const { id } = await orderInProgress([partItem(filtro, '1')], otro.id)

    // Mientras no se termine, no cuenta como uso.
    const before = await json(await call('GET', `/api/inventory/parts/for-vehicle?vehicleId=${vehicleId}`), 200, vehiclePartSchema.array())
    expect(before.some((p) => p.id === filtro)).toBe(false)

    await json(await move(id, 'in_progress', 'finished'), 200, orderDetailSchema)
    const parts = await json(await call('GET', `/api/inventory/parts/for-vehicle?vehicleId=${vehicleId}`), 200, vehiclePartSchema.array())
    expect(parts.find((p) => p.id === filtro)).toMatchObject({ fit: 'used', usage: { times: 1, years: [2012] } })

    // También por modelo y año (Consulta) y la búsqueda lo marca como "le queda".
    const byModel = await json(await call('GET', `/api/inventory/parts/for-vehicle?modelId=${modelId}&year=2015`), 200, vehiclePartSchema.array())
    expect(byModel.some((p) => p.id === filtro && p.fit === 'used')).toBe(true)
  })
})

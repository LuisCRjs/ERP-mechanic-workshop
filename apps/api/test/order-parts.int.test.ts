import {
  customerSchema, orderDetailSchema, orderHistorySchema, orderPartTrackSchema, orderSchema, partSchema, pendingPartsSchema,
  receiptSchema, supplierSchema, userSchema, vehicleSchema, workOrderDetailSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv, supplierInput } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let counter: string
let mechanic: { id: string; cookie: string }
let vehicleId: string
let supplierId: string

const call = (method: string, path: string, body?: unknown, cookie = counter) => env.request(path, { method, cookie, body })
async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}
async function ok(res: Response) {
  expect(res.status, res.status === 204 ? '' : await res.clone().text()).toBe(204)
}
const newPart = (name: string, initialStock: string | null = null, lastCost = '100') => env.createPart(admin, { name, initialStock, lastCost })
const stockOf = async (id: string) => Number((await json(await call('GET', `/api/inventory/parts/${id}`), 200, partSchema)).stock)
const move = (id: string, from: string, to: string, cookie = counter, base = 'orders') =>
  call('POST', `/api/${base}/${id}/status`, { from, to, reason: null }, cookie)

/** Orden aprobada, con mecánico, que necesita la pieza. */
async function approved(partId: string, quantity = '1') {
  const o = await json(
    await call('POST', '/api/orders', {
      vehicle: { mode: 'existing', id: vehicleId }, mileage: '1000', fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null,
    }),
    201, orderSchema,
  )
  const d = await json(
    await call('POST', `/api/orders/${o.id}/items`, {
      kind: 'part', partId, serviceId: null, laborMode: null, description: 'Pieza', quantity, unitPrice: '500', discountPercent: '0',
    }),
    201, orderDetailSchema,
  )
  await json(await call('PUT', `/api/orders/${o.id}/mechanic`, { mechanicId: mechanic.id }), 200, orderDetailSchema)
  await json(await move(o.id, 'reception', 'approved'), 200, orderDetailSchema)
  return { id: o.id, itemId: d.quote.items[0]!.id }
}
type O = Awaited<ReturnType<typeof approved>>
const track = async (o: O) => (await json(await call('GET', `/api/orders/${o.id}/parts`), 200, orderPartTrackSchema.array()))[0]!
const pending = async () => json(await call('GET', '/api/orders/parts'), 200, pendingPartsSchema)
const requestsOf = async (o: O) => (await pending()).requests.filter((r) => r.order.id === o.id)
const order = (o: O, quantity: string, extra: Record<string, unknown> = {}) =>
  call('POST', '/api/orders/parts/order', {
    supplierId, method: 'whatsapp', promisedOn: null, arrived: false, items: [{ orderId: o.id, itemId: o.itemId, quantity }], ...extra,
  })
const act = (id: string, action: string) => call('POST', `/api/orders/parts/${id}/action`, { action })
const reject = (o: O) => call('POST', `/api/work/${o.id}/items/${o.itemId}/reject`, { note: 'Rosca distinta' }, mechanic.cookie)
async function receive(partId: string, quantity: string, unitCost = '100', supplier = supplierId) {
  const r = await json(
    await call('POST', '/api/inventory/receipts', {
      supplierId: supplier, supplierInvoice: null, receivedOn: '2026-12-20', paymentTerms: 'cash', dueOn: null, invoiceTotal: null, notes: null,
      lines: [{ partId, quantity, unitCost }],
    }),
    201, receiptSchema,
  )
  return json(await call('POST', `/api/inventory/receipts/${r.id}/apply`), 200, receiptSchema)
}

beforeAll(async () => {
  env = await createTestEnv()
  admin = await env.login(ADMIN.email, ADMIN.password)
  const user = async (role: string, email: string) => {
    const u = await json(await call('POST', '/api/users', { name: `Piezas ${role}`, email, password: 'secreto-123', role }, admin), 201, userSchema)
    return { id: u.id, cookie: await env.login(email, 'secreto-123') }
  }
  counter = (await user('reception', 'rec-piezas@x.com')).cookie
  mechanic = await user('mechanic', 'mec-piezas@x.com')
  const c = await json(await call('POST', '/api/customers', { name: 'Cliente Piezas', phone: '5512312377', email: null, rfc: null, address: null, notes: null }), 201, customerSchema)
  vehicleId = (await json(
    await call('POST', '/api/vehicles', { customerId: c.id, plates: 'PZA123A', vin: null, make: 'Nissan', model: 'Tiida', year: 2015, color: null, engine: null, notes: null }),
    201, vehicleSchema,
  )).id
  supplierId = (await json(await call('POST', '/api/suppliers', supplierInput({ name: 'Refa Piezas', phone: '5511112222' })), 201, supplierSchema)).id
})
afterAll(() => env.close())

describe('seguimiento de piezas', () => {
  it('la primera aprobada aparta la existencia; a la otra le falta pedirla', async () => {
    const part = await newPart('Pzx reparto', '1')
    const [a, b] = [await approved(part), await approved(part)]
    expect((await track(a)).situation).toBe('in_stock')
    expect(await track(b)).toMatchObject({ situation: 'to_order', missing: '1.000' })
    // Si la primera se cancela, la pieza queda libre para la segunda.
    await json(await call('POST', `/api/orders/${a.id}/status`, { from: 'approved', to: 'cancelled', reason: 'Prueba' }), 200, orderDetailSchema)
    expect((await track(b)).situation).toBe('in_stock')
  })

  it('pedida → ya llegó → el mecánico termina → se captura la factura', async () => {
    const part = await newPart('Pzx flujo')
    const o = await approved(part, '2')
    await json(await move(o.id, 'approved', 'in_progress', mechanic.cookie, 'work'), 200, workOrderDetailSchema)
    const early = await move(o.id, 'in_progress', 'finished', mechanic.cookie, 'work')
    expect(early.status).toBe(409)
    expect(((await early.json()) as { error: string }).error).toMatch(/falta que llegue: Pieza/)

    await ok(await order(o, '2', { promisedOn: '2020-01-01' }))
    expect((await order(o, '1')).status).toBe(409)
    const [r] = await requestsOf(o)
    expect(r).toMatchObject({ status: 'ordered', overdue: true, supplier: { name: 'Refa Piezas', phone: '5511112222' } })
    const work = await json(await call('GET', `/api/work/${o.id}`, undefined, mechanic.cookie), 200, workOrderDetailSchema)
    expect(work).toMatchObject({ missingParts: 1, items: [{ part: { situation: 'ordered', promisedOn: '2020-01-01' } }] })

    await ok(await act(r!.id, 'arrived'))
    expect((await act(r!.id, 'arrived')).status).toBe(409)
    expect((await track(o)).situation).toBe('arrived')
    await json(await move(o.id, 'in_progress', 'finished', mechanic.cookie, 'work'), 200, workOrderDetailSchema)
    expect(await stockOf(part)).toBe(-2)
    expect((await act(r!.id, 'not_arrived')).status).toBe(409)

    // Existencia de menos por lo instalado sin capturar: otra orden no se confunde.
    const other = await approved(part)
    expect(await track(other)).toMatchObject({ situation: 'to_order', missing: '1.000' })
    await receive(part, '3')
    expect(await stockOf(part)).toBe(1)
    expect(await requestsOf(o)).toEqual([])
    expect((await track(other)).situation).toBe('in_stock')
  })

  it('la entrada recibe lo pedido aunque nadie marque "Ya llegó", y si llega una parte lo demás sigue en camino', async () => {
    const part = await newPart('Pzx parcial')
    const o = await approved(part, '4')
    await ok(await order(o, '4'))
    const receipt = await receive(part, '3')
    expect(await track(o)).toMatchObject({ situation: 'ordered', missing: '0.000' })
    expect((await requestsOf(o)).map((r) => [r.status, r.quantity])).toEqual([['ordered', '1.000']])
    // Al cancelar la entrada, las piezas siguen en el taller y su factura vuelve a faltar.
    await json(await call('POST', `/api/inventory/receipts/${receipt.id}/cancel`, { reason: 'Error' }, admin), 200, receiptSchema)
    expect((await requestsOf(o)).map((r) => [r.status, r.captured, r.quantity]).sort()).toEqual([['arrived', false, '3.000'], ['ordered', false, '1.000']])
  })

  it('una entrada de otro proveedor no recibe el pedido', async () => {
    const part = await newPart('Pzx otro')
    const o = await approved(part)
    await ok(await order(o, '1'))
    const other = await json(await call('POST', '/api/suppliers', supplierInput({ name: 'Otro Proveedor Piezas' })), 201, supplierSchema)
    await receive(part, '1', '100', other.id)
    expect((await requestsOf(o))[0]).toMatchObject({ status: 'ordered', captured: false })
  })

  it('si no le queda, vuelve a faltar y queda por devolver', async () => {
    const part = await newPart('Pzx malo')
    const o = await approved(part)
    expect((await reject(o)).status).toBe(409)
    await ok(await order(o, '1', { arrived: true, method: 'pickup' }))
    expect((await track(o)).situation).toBe('arrived')
    await json(await reject(o), 200, workOrderDetailSchema)
    expect((await track(o)).situation).toBe('to_order')
    const [r] = await requestsOf(o)
    expect(r).toMatchObject({ status: 'rejected', note: 'Rosca distinta' })
    await ok(await act(r!.id, 'returned'))
    expect(await requestsOf(o)).toEqual([])
  })

  it('la que salió del almacén y no quedó no se vuelve a apartar hasta resolverla', async () => {
    const part = await newPart('Pzx almacén', '1')
    const o = await approved(part)
    await json(await reject(o), 200, workOrderDetailSchema)
    expect((await track(o)).situation).toBe('to_order')
    await ok(await act((await requestsOf(o))[0]!.id, 'kept'))
    expect((await track(o)).situation).toBe('in_stock')
  })

  it('si costó más, solo el Administrador decide; reautorizar regresa la orden a Cotización y conserva la pieza', async () => {
    const part = await newPart('Pzx caro')
    const o = await approved(part)
    await ok(await order(o, '1'))
    await receive(part, '1', '150')
    const [r] = await requestsOf(o)
    expect(r).toMatchObject({ priceReview: 'pending', unitCost: '150.0000', quotedCost: '100.0000' })
    const decide = (decision: string, cookie: string) => call('POST', `/api/orders/parts/${r!.id}/price`, { decision }, cookie)
    expect((await decide('keep', counter)).status).toBe(403)
    await ok(await decide('reauthorize', admin))
    expect((await decide('keep', admin)).status).toBe(409)
    expect((await json(await call('GET', `/api/orders/${o.id}`), 200, orderDetailSchema)).status).toBe('quote')
    expect((await track(o)).situation).toBe('arrived')
    const steps = (await json(await call('GET', `/api/orders/${o.id}/history`), 200, orderHistorySchema)).flatMap((e) => (e.action === 'part_tracking' ? [e.data.step] : []))
    expect(steps).toEqual(['ordered', 'arrived', 'price_reauthorized'])
  })

  it('reautorizar una orden en proceso para el tiempo del mecánico, que puede empezar otra', async () => {
    const part = await newPart('Pzx caro en proceso')
    const o = await approved(part)
    await ok(await order(o, '1'))
    await json(await move(o.id, 'approved', 'in_progress', mechanic.cookie, 'work'), 200, workOrderDetailSchema)
    await receive(part, '1', '150')
    const [r] = await requestsOf(o)
    await ok(await call('POST', `/api/orders/parts/${r!.id}/price`, { decision: 'reauthorize' }, admin))
    const work = await json(await call('GET', `/api/work/${o.id}`, undefined, mechanic.cookie), 200, workOrderDetailSchema)
    expect(work).toMatchObject({ status: 'quote', timer: { runningSince: null, stop: { reason: 'moved' } } })
    expect((await track(o)).situation).toBe('arrived')
    const other = await approved(await newPart('Pzx siguiente', '1'))
    await json(await move(other.id, 'approved', 'in_progress', mechanic.cookie, 'work'), 200, workOrderDetailSchema)
  })

  it('si costó igual o menos no se revisa, y dos pedidos a la vez no se duplican', async () => {
    const part = await newPart('Pzx doble')
    const o = await approved(part)
    const statuses = (await Promise.all([order(o, '1'), order(o, '1')])).map((r) => r.status)
    expect(statuses.sort()).toEqual([204, 409])
    await receive(part, '1', '90')
    expect(await requestsOf(o)).toEqual([])
  })

  it('propone el proveedor preferido y el mecánico no ve ni mueve los pedidos', async () => {
    const part = await newPart('Pzx termo')
    await receive(part, '1')
    await approved(part)
    const second = await approved(part)
    const row = (await pending()).toOrder.find((r) => r.order.id === second.id)
    expect(row?.supplier?.name).toBe('Refa Piezas')
    expect((await call('GET', '/api/orders/parts', undefined, mechanic.cookie)).status).toBe(403)
  })
})

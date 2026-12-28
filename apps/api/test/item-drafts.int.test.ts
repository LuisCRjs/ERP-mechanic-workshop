import {
  customerSchema, draftOrderSchema, itemDraftSchema, orderDetailSchema, orderHistorySchema, orderSchema, servicePackageSchema, userSchema, vehicleSchema, workOrderDetailSchema,
} from '@erp/shared'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let vehicleId: string
let partId: string
let mia: { id: string; cookie: string }
let teo: { id: string; cookie: string }

const call = (method: string, path: string, body?: unknown, cookie = admin) => env.request(path, { method, cookie, body })
async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}
async function newOrder() {
  const { id } = await json(
    await call('POST', '/api/orders', {
      vehicle: { mode: 'existing', id: vehicleId }, mileage: '100', fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null,
    }),
    201, orderSchema,
  )
  await json(await call('PUT', `/api/orders/${id}/mechanic`, { mechanicId: mia.id }), 200, orderDetailSchema)
  return id
}
const ask = (id: string, descriptions: string[], cookie = mia.cookie) =>
  call('POST', `/api/work/${id}/drafts`, { items: descriptions.map((description) => ({ kind: 'part', description, quantity: '2' })) }, cookie)
const drafts = async (id: string) => json(await call('GET', `/api/orders/${id}/drafts`), 200, itemDraftSchema.array())
const resolve = (id: string, draftId: string) =>
  call('POST', `/api/orders/${id}/drafts/${draftId}/item`, {
    kind: 'part', partId, serviceId: null, laborMode: null, description: 'Pedix Gonher GP-1', quantity: '2', unitPrice: '321.09', discountPercent: '0',
  })
const dismiss = (id: string, draftId: string, reason = 'No lo autorizó') => call('POST', `/api/orders/${id}/drafts/${draftId}/dismiss`, { reason })
const move = (id: string, from: string, to: string) => call('POST', `/api/orders/${id}/status`, { from, to, reason: null })

beforeAll(async () => {
  env = await createTestEnv()
  admin = await env.login(ADMIN.email, ADMIN.password)
  const mechanic = async (email: string) => {
    const u = await json(await call('POST', '/api/users', { name: 'Mec Pedidos', email, password: 'secreto-123', role: 'mechanic' }), 201, userSchema)
    return { id: u.id, cookie: await env.login(email, 'secreto-123') }
  }
  mia = await mechanic('mia-d@x.com')
  teo = await mechanic('teo-d@x.com')
  partId = await env.createPart(admin, { name: 'Pedix', initialStock: '50' })
  const c = await json(await call('POST', '/api/customers', { name: 'Cliente Pedidos', phone: '5512312355', email: null, rfc: null, address: null, notes: null }), 201, customerSchema)
  vehicleId = (await json(
    await call('POST', '/api/vehicles', { customerId: c.id, plates: 'PDD123A', vin: null, make: 'Nissan', model: 'Sentra', year: 2016, color: null, engine: null, notes: null }),
    201, vehicleSchema,
  )).id
})
afterAll(() => env.close())

it('el mecánico pide en genérico y el mostrador lo cambia por el producto real', async () => {
  const id = await newOrder()
  const asked = await json(await ask(id, ['Filtro de aceite', 'Filtro de aire']), 201, workOrderDetailSchema)
  expect(asked).toMatchObject({ pendingDrafts: 2, items: [] })
  const [aceite, aire] = await drafts(id)
  expect(aceite).toMatchObject({ description: 'Filtro de aceite', quantity: '2.00', dismissReason: null })

  const order = await json(await resolve(id, aceite!.id), 201, orderDetailSchema)
  expect(order.quote.items).toMatchObject([{ partId, description: 'Pedix Gonher GP-1' }])
  // Dos personas no lo agregan dos veces.
  expect((await resolve(id, aceite!.id)).status).toBe(409)
  expect((await call('POST', `/api/orders/${id}/drafts/${aire!.id}/dismiss`, { reason: ' ' })).status).toBe(400)
  expect((await dismiss(id, aire!.id)).status).toBe(200)

  const text = await (await call('GET', `/api/work/${id}`, undefined, mia.cookie)).text()
  expect(text).not.toContain('321.09')
  expect(workOrderDetailSchema.parse(JSON.parse(text))).toMatchObject({
    pendingDrafts: 0,
    items: [{ description: 'Pedix Gonher GP-1' }],
    drafts: [{ description: 'Filtro de aire', dismissReason: 'No lo autorizó' }],
  })
  const events = await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)
  expect(events.find((e) => e.action === 'item_added')?.data).toMatchObject({ requested: 'Filtro de aceite' })

  // Si se borra la partida, lo pedido vuelve a faltar.
  await json(await call('DELETE', `/api/orders/${id}/items/${order.quote.items[0]!.id}`), 200, orderDetailSchema)
  expect((await drafts(id)).filter((d) => d.dismissReason === null).map((d) => d.description)).toEqual(['Filtro de aceite'])
})

it('no se envía ni se termina con algo sin elegir; lo pedido después de autorizar aparece en Inicio', async () => {
  const id = await newOrder()
  await ask(id, ['Bujías'])
  const [first] = await drafts(id)
  await json(await resolve(id, first!.id), 201, orderDetailSchema)
  await ask(id, ['Banda'])
  await json(await move(id, 'reception', 'quote'), 200, orderDetailSchema)
  const inHome = async () => (await json(await call('GET', '/api/orders/drafts'), 200, draftOrderSchema.array())).find((o) => o.id === id)
  // Sin enviar ya sale en Por cotizar.
  expect(await inHome()).toBeUndefined()
  expect((await call('PUT', `/api/orders/${id}/quote-sent`, { sent: true })).status).toBe(409)
  await json(await move(id, 'quote', 'in_progress'), 200, orderDetailSchema)
  expect((await inHome())?.drafts).toMatchObject([{ description: 'Banda' }])
  expect((await move(id, 'in_progress', 'finished')).status).toBe(409)
  await dismiss(id, (await drafts(id))[0]!.id)
  await json(await move(id, 'in_progress', 'finished'), 200, orderDetailSchema)
  expect((await ask(id, ['Tarde'])).status).toBe(409)
})

it('el mecánico quita lo suyo; no toca otras órdenes ni las rutas del mostrador', async () => {
  const id = await newOrder()
  await ask(id, ['Amortiguadores'])
  const [d] = await drafts(id)
  expect((await ask(id, ['x'], teo.cookie)).status).toBe(404)
  expect((await call('DELETE', `/api/work/${id}/drafts/${d!.id}`, undefined, teo.cookie)).status).toBe(404)
  expect((await call('GET', `/api/orders/${id}/drafts`, undefined, mia.cookie)).status).toBe(403)
  expect((await call('POST', `/api/work/${id}/drafts`, { items: [] }, mia.cookie)).status).toBe(400)
  await json(await call('DELETE', `/api/work/${id}/drafts/${d!.id}`, undefined, mia.cookie), 200, workOrderDetailSchema)
  expect(await drafts(id)).toEqual([])
})

it('un paquete llena los renglones por elegir y el mostrador los confirma o los quita', async () => {
  const input = {
    name: 'Servicio menor',
    items: [
      { kind: 'part', description: 'Filtro de aceite', quantity: '1' },
      { kind: 'labor', description: 'Cambio de aceite', quantity: '1' },
    ],
  }
  const pack = await json(await call('POST', '/api/services/packages', input), 201, servicePackageSchema)
  expect((await call('POST', '/api/services/packages', { ...input, name: 'SERVICIO MENOR' })).status).toBe(409)
  expect((await call('POST', '/api/services/packages', { ...input, name: 'Vacío', items: [] })).status).toBe(400)
  expect((await call('GET', '/api/services/packages', undefined, mia.cookie)).status).toBe(403)

  const id = await newOrder()
  const addPack = () => call('POST', `/api/orders/${id}/packages`, { packageId: pack.id })
  await json(await addPack(), 201, orderDetailSchema)
  expect((await addPack()).status).toBe(409)
  const rows = await drafts(id)
  expect(rows.map((d) => [d.description, d.packageName])).toEqual([['Cambio de aceite', 'Servicio menor'], ['Filtro de aceite', 'Servicio menor']])

  // El mecánico lo ve, pero no lo quita; el mostrador sí, sin motivo.
  expect((await call('DELETE', `/api/work/${id}/drafts/${rows[0]!.id}`, undefined, mia.cookie)).status).toBe(403)
  await json(await call('DELETE', `/api/orders/${id}/drafts/${rows[0]!.id}`), 200, orderDetailSchema)
  await json(await resolve(id, rows[1]!.id), 201, orderDetailSchema)
  // Lo que pidió el mecánico no se quita sin motivo.
  await ask(id, ['Bujías'])
  const mine = (await drafts(id)).find((d) => d.packageName === null)!
  expect((await call('DELETE', `/api/orders/${id}/drafts/${mine.id}`)).status).toBe(403)

  const events = await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)
  expect(events.some((e) => e.action === 'drafts_added' && e.data.package === 'Servicio menor')).toBe(true)

  // Cambiar o borrar el paquete no toca la orden.
  await json(await call('PUT', `/api/services/packages/${pack.id}`, { ...input, name: 'Menor' }), 200, servicePackageSchema)
  expect((await call('DELETE', `/api/services/packages/${pack.id}`)).status).toBe(204)
  expect((await addPack()).status).toBe(404)
  expect((await json(await call('GET', `/api/orders/${id}`), 200, orderDetailSchema)).quote.items).toHaveLength(1)
})

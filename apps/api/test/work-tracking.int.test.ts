import { orderWorkSessions, eq, sql } from '@erp/db'
import {
  customerSchema, floorOrderSchema, orderDetailSchema, orderHistorySchema, orderSchema, orderWorkSchema, userSchema, vehicleSchema,
  vehicleVisitSchema, workOrderDetailSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv, ORIGIN } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let customerId: string
let vehicleId: string
type Mechanic = { id: string; cookie: string }
let eva: Mechanic
let leo: Mechanic
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])

const call = (method: string, path: string, body?: unknown, cookie = admin) => env.request(path, { method, cookie, body })
const work = (method: string, path: string, body?: unknown, who = eva) => call(method, `/api/work/${path}`, body, who.cookie)
async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}
const detail = async (res: Response | Promise<Response>, status = 200) => json(await res, status, workOrderDetailSchema)
const move = (id: string, from: string, to: string) => call('POST', `/api/orders/${id}/status`, { from, to, reason: null })
const upload = (id: string, data: Buffer, who = eva, stage = 'problem') =>
  env.app.request(`/api/work/${id}/photos?stage=${stage}`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: who.cookie, 'content-type': 'image/jpeg' },
    body: new Uint8Array(data),
  })

async function newVehicle(plates: string) {
  return (await json(
    await call('POST', '/api/vehicles', { customerId, plates, vin: null, make: 'Nissan', model: 'March', year: 2018, color: null, engine: null, notes: null }),
    201, vehicleSchema,
  )).id
}
async function newOrder({ who = eva, vehicle = vehicleId, approve = true } = {}) {
  const { id } = await json(
    await call('POST', '/api/orders', {
      vehicle: { mode: 'existing', id: vehicle }, mileage: '5000', fuelLevel: null, reason: 'Frenos', belongings: [], otherBelongings: null, damageNotes: null,
    }),
    201, orderSchema,
  )
  await json(await call('PUT', `/api/orders/${id}/mechanic`, { mechanicId: who.id }), 200, orderDetailSchema)
  const d = await json(
    await call('POST', `/api/orders/${id}/items`, {
      kind: 'labor', partId: null, serviceId: null, laborMode: 'fixed', description: 'Cambio de balatas', quantity: '1', unitPrice: '987.65', discountPercent: '0',
    }),
    201, orderDetailSchema,
  )
  if (approve) await json(await move(id, 'reception', 'approved'), 200, orderDetailSchema)
  return { id, itemId: d.quote.items[0]!.id }
}
const begin = (id: string, who = eva) => detail(work('POST', `${id}/status`, { from: 'approved', to: 'in_progress', reason: null }, who))
/** Adelanta el reloj: mueve hacia atrás el inicio del periodo abierto. */
const rewind = (orderId: string, interval: string) =>
  env.db.update(orderWorkSessions).set({ startedAt: sql`now() - ${interval}::interval` }).where(eq(orderWorkSessions.orderId, orderId))

beforeAll(async () => {
  env = await createTestEnv()
  admin = await env.login(ADMIN.email, ADMIN.password)
  const mechanic = async (name: string, email: string) => {
    const u = await json(await call('POST', '/api/users', { name, email, password: 'secreto-123', role: 'mechanic' }), 201, userSchema)
    return { id: u.id, cookie: await env.login(email, 'secreto-123') }
  }
  eva = await mechanic('Eva Tiempo', 'eva-t@x.com')
  leo = await mechanic('Leo Tiempo', 'leo-t@x.com')
  customerId = (await json(await call('POST', '/api/customers', { name: 'Cliente Tiempo', phone: '5512312399', email: null, rfc: null, address: null, notes: null }), 201, customerSchema)).id
  vehicleId = await newVehicle('TMP123A')
})
afterAll(() => env.close())

describe('tiempo y pausas', () => {
  it('cuenta al empezar, se detiene al pausar y al terminar', async () => {
    const { id } = await newOrder()
    expect((await begin(id)).timer).toMatchObject({ workedSeconds: 0, stale: false, stop: null, runningSince: expect.any(Date) })
    expect((await work('POST', `${id}/pause`, { reason: 'other', note: '' })).status).toBe(400)
    const paused = await detail(work('POST', `${id}/pause`, { reason: 'waiting_part', note: 'Falta el disco' }))
    expect(paused.timer).toMatchObject({ runningSince: null, stop: { reason: 'waiting_part', note: 'Falta el disco' } })
    expect((await work('POST', `${id}/pause`, { reason: 'break', note: '' })).status).toBe(409)
    const floor = await json(await call('GET', '/api/orders/floor'), 200, floorOrderSchema.array())
    expect(floor.find((o) => o.id === id)).toMatchObject({ mechanic: { name: 'Eva Tiempo' }, tasksDone: 0, tasksTotal: 1, timer: { stop: { reason: 'waiting_part' } } })

    await detail(work('POST', `${id}/resume`))
    const done = await detail(work('POST', `${id}/status`, { from: 'in_progress', to: 'finished', reason: null }))
    expect(done.timer).toMatchObject({ runningSince: null, stop: { reason: 'finished' } })
    expect((await work('POST', `${id}/resume`)).status).toBe(409)
  })

  it('solo trabaja en una a la vez: empezar otra pausa la primera', async () => {
    const [a, b] = [await newOrder(), await newOrder()]
    await begin(a.id)
    await begin(b.id)
    expect((await detail(work('GET', a.id))).timer.stop?.reason).toBe('switched')
    // Reanudar las dos al mismo tiempo deja solo una corriendo.
    await Promise.all([detail(work('POST', `${a.id}/resume`)), detail(work('POST', `${b.id}/resume`))])
    const running = [await detail(work('GET', a.id)), await detail(work('GET', b.id))].filter((o) => o.timer.runningSince)
    expect(running).toHaveLength(1)
    // Otro mecánico no se ve afectado.
    const c = await newOrder({ who: leo })
    await begin(c.id, leo)
    expect([await detail(work('GET', a.id)), await detail(work('GET', b.id))].filter((o) => o.timer.runningSince)).toHaveLength(1)
    // Al reasignarla, el tiempo de quien la tenía se detiene.
    await json(await call('PUT', `/api/orders/${c.id}/mechanic`, { mechanicId: eva.id }), 200, orderDetailSchema)
    expect((await detail(work('GET', c.id))).timer.stop?.reason).toBe('moved')
  })

  it('si se quedó corriendo desde otro día pide la hora en que paró', async () => {
    const { id } = await newOrder()
    const next = await newOrder()
    await begin(id)
    await rewind(id, '30 hours')
    expect((await detail(work('GET', id))).timer.stale).toBe(true)
    expect((await work('POST', `${id}/status`, { from: 'in_progress', to: 'finished', reason: null })).status).toBe(409)
    expect((await work('POST', `${next.id}/status`, { from: 'approved', to: 'in_progress', reason: null })).status).toBe(409)
    const pause = (hoursAgo: number | null) =>
      work('POST', `${id}/pause`, { reason: 'end_of_day', note: '', stoppedAt: hoursAgo === null ? null : new Date(Date.now() - hoursAgo * 3600_000).toISOString() })
    expect((await pause(null)).status).toBe(400)
    expect((await pause(40)).status).toBe(400)
    const { timer } = await detail(pause(28))
    expect(timer.workedSeconds).toBeGreaterThan(7190)
    expect(timer.workedSeconds).toBeLessThan(7210)
    await begin(next.id)
  })
})

describe('tareas y revisión', () => {
  it('marca la mano de obra como hecha solo en proceso', async () => {
    const { id, itemId } = await newOrder()
    expect((await work('PUT', `${id}/items/${itemId}/done`, { done: true })).status).toBe(409)
    await begin(id)
    expect((await detail(work('PUT', `${id}/items/${itemId}/done`, { done: true }))).items[0]!.done).toBe(true)
    expect(await json(await call('GET', `/api/orders/${id}/work`), 200, orderWorkSchema)).toMatchObject({ tasks: [{ description: 'Cambio de balatas', done: true }] })
  })

  it('guarda, corrige y quita puntos; queda en el historial', async () => {
    const { id } = await newOrder({ approve: false })
    const point = (p: string, result: string | null, note = '') => work('PUT', `${id}/inspection/${p}`, { result, note })
    await detail(point('brakes_front', 'soon'))
    await detail(point('brakes_front', 'urgent', 'Al 5%'))
    await detail(point('tires', 'good'))
    expect((await detail(point('tires', null))).inspection).toEqual([{ point: 'brakes_front', result: 'urgent', note: 'Al 5%' }])
    expect((await point('no_existe', 'good')).status).toBe(400)
    expect((await work('PUT', `${id}/inspection/tires`, { result: 'good', note: '' }, leo)).status).toBe(404)
    const events = await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)
    expect(events.filter((e) => e.action === 'inspection_updated')).toHaveLength(4)
  })
})

describe('fotos', () => {
  it('las sube el mecánico, las ve el mostrador y las borra su autor o el Administrador', async () => {
    const { id } = await newOrder({ approve: false })
    const one = await detail(upload(id, JPG), 201)
    expect(one.photos).toMatchObject([{ stage: 'problem', author: { name: 'Eva Tiempo' } }])
    const photo = one.photos[0]!.id
    const res = await call('GET', `/api/orders/${id}/photos/${photo}`)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    expect(Buffer.from(await res.arrayBuffer())).toEqual(JPG)
    expect((await work('GET', `${id}/photos/${photo}`)).status).toBe(200)
    // Ni otro mecánico ni desde otra orden.
    expect((await work('GET', `${id}/photos/${photo}`, undefined, leo)).status).toBe(404)
    const other = await newOrder({ approve: false })
    expect((await work('GET', `${other.id}/photos/${photo}`)).status).toBe(404)
    expect((await upload(id, JPG, leo)).status).toBe(404)
    expect((await upload(id, Buffer.from('<svg/>'))).status).toBe(415)
    expect((await upload(id, Buffer.concat([JPG, Buffer.alloc(5 * 1024 * 1024)]))).status).toBe(413)

    expect((await detail(work('DELETE', `${id}/photos/${photo}`))).photos).toEqual([])
    expect((await call('GET', `/api/orders/${id}/photos/${photo}`)).status).toBe(404)
    const two = await detail(upload(id, JPG, eva, 'done'), 201)
    expect((await call('DELETE', `/api/orders/${id}/photos/${two.photos[0]!.id}`)).status).toBe(204)
  })
})

it('historial del vehículo: visitas terminadas, sin precios ni cliente', async () => {
  const vehicle = await newVehicle('VIS123A')
  const first = await newOrder({ vehicle })
  await detail(work('PUT', `${first.id}/inspection/battery`, { result: 'soon', note: '' }))
  await begin(first.id)
  await detail(work('POST', `${first.id}/status`, { from: 'in_progress', to: 'finished', reason: null }))
  const second = await newOrder({ vehicle, approve: false })
  const res = await work('GET', `${second.id}/visits`)
  const text = await res.clone().text()
  expect(text).not.toMatch(/987|unitPrice|Cliente Tiempo|5512312399/)
  expect(await json(res, 200, vehicleVisitSchema.array())).toMatchObject([
    { id: first.id, mileage: 5000, items: [{ description: 'Cambio de balatas' }], warnings: [{ point: 'battery', result: 'soon' }] },
  ])
  expect((await work('GET', `${second.id}/visits`, undefined, leo)).status).toBe(404)
})

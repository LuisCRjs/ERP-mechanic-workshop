import { customerSchema, type OrderDetail, orderDetailSchema, orderSchema, vehicleSchema, workshopSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv, ORIGIN } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let mechanicCookie: string
let orderId: string

/** PNG de 1×1 píxel. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

const call = (method: string, path: string, body?: unknown, cookie = adminCookie) =>
  env.request(path, { method, cookie, body })

let partId: string

const part = (extra: object = {}) => ({
  kind: 'part',
  partId,
  laborMode: null,
  description: 'Balatas delanteras',
  quantity: '2',
  unitPrice: '350',
  discountPercent: '10',
  ...extra,
})

/** Sube el logo con el cuerpo crudo (no JSON). */
const uploadLogo = (data: Buffer, cookie = adminCookie) =>
  env.app.request('/api/workshop/logo', {
    method: 'PUT',
    headers: { origin: ORIGIN, cookie, 'content-type': 'image/png' },
    body: data,
  })

async function createUser(role: string, email: string) {
  const res = await call('POST', '/api/users', { name: `Usuario ${role}`, email, password: 'secreto-123', role })
  expect(res.status).toBe(201)
  return env.login(email, 'secreto-123')
}

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  partId = await env.createPart(adminCookie, { name: 'Balatas delanteras' })
  receptionCookie = await createUser('reception', 'rec-quotes@x.com')
  mechanicCookie = await createUser('mechanic', 'mec-quotes@x.com')
  const customer = await json(
    await call('POST', '/api/customers', {
      name: 'Ana Cotización',
      phone: '5512341234',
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
      plates: 'COT123A',
      vin: null,
      make: 'Nissan',
      model: 'Sentra',
      year: 2020,
      color: null,
      engine: null,
      notes: null,
    }),
    201,
    vehicleSchema,
  )
  const order = await json(
    await call('POST', '/api/orders', {
      vehicle: { mode: 'existing', id: vehicle.id },
      mileage: '45,000',
      fuelLevel: null,
      reason: 'Servicio de frenos',
      belongings: [],
      otherBelongings: null,
      damageNotes: null,
    }),
    201,
    orderSchema,
  )
  orderId = order.id
})
afterAll(() => env.close())

describe('datos del taller', () => {
  it('todos los leen; solo el admin los cambia', async () => {
    const workshop = await json(await call('GET', '/api/workshop', undefined, mechanicCookie), 200, workshopSchema)
    expect(workshop).toMatchObject({ laborRate: '0.00', quoteValidityDays: 15, logoUpdatedAt: null })

    const settings = {
      name: 'Taller Prueba',
      address: 'Av. Siempre Viva 742',
      phone: '55 1234 5678',
      rfc: 'tpr010101ab1',
      laborRate: '$450',
      quoteValidityDays: '10',
      quoteTerms: 'Precios sujetos a cambio.',
    }
    expect((await call('PUT', '/api/workshop', settings, receptionCookie)).status).toBe(403)
    expect(await json(await call('PUT', '/api/workshop', settings), 200, workshopSchema)).toMatchObject({
      name: 'Taller Prueba',
      phone: '5512345678',
      rfc: 'TPR010101AB1',
      laborRate: '450.00',
      quoteValidityDays: 10,
    })
  })

  it('color de marca: solo el admin lo cambia; null regresa al gris', async () => {
    expect((await call('PUT', '/api/workshop/appearance', { brandColor: '#2563eb' }, receptionCookie)).status).toBe(403)
    expect((await call('PUT', '/api/workshop/appearance', { brandColor: 'azul' })).status).toBe(400)

    const blue = await json(await call('PUT', '/api/workshop/appearance', { brandColor: '#2563EB' }), 200, workshopSchema)
    expect(blue).toMatchObject({ brandColor: '#2563eb', name: 'Taller Prueba' })
    const read = await json(await call('GET', '/api/workshop', undefined, mechanicCookie), 200, workshopSchema)
    expect(read.brandColor).toBe('#2563eb')

    const gray = await json(await call('PUT', '/api/workshop/appearance', { brandColor: null }), 200, workshopSchema)
    expect(gray.brandColor).toBeNull()
  })

  it('logo: solo PNG o JPG de verdad, máximo 1 MB', async () => {
    expect((await uploadLogo(PNG, receptionCookie)).status).toBe(403)
    expect((await uploadLogo(Buffer.from('no soy una imagen'))).status).toBe(415)
    expect((await uploadLogo(Buffer.alloc(1024 * 1024 + 1))).status).toBe(413)

    const withLogo = await json(await uploadLogo(PNG), 200, workshopSchema)
    expect(withLogo.logoUpdatedAt).not.toBeNull()
    const logo = await call('GET', '/api/workshop/logo', undefined, mechanicCookie)
    expect(logo.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await logo.arrayBuffer()).equals(PNG)).toBe(true)
  })
})

describe('partidas y cotización', () => {
  let detail: OrderDetail

  it('la orden nueva no tiene partidas ni descuento', async () => {
    detail = await json(await call('GET', `/api/orders/${orderId}`), 200, orderDetailSchema)
    expect(detail.quote).toEqual({
      items: [],
      discount: { type: 'none' },
      totals: {
        subtotal: '0.00',
        itemDiscounts: '0.00',
        orderDiscount: '0.00',
        taxableAmount: '0.00',
        tax: '0.00',
        total: '0.00',
      },
    })
  })

  it('agrega refacciones y mano de obra (fija y por horas) en orden, con sus importes', async () => {
    await json(await call('POST', `/api/orders/${orderId}/items`, part(), receptionCookie), 201, orderDetailSchema)
    await json(
      await call('POST', `/api/orders/${orderId}/items`, {
        ...part({ kind: 'labor', laborMode: 'fixed', description: 'Cambio de balatas', quantity: '1', unitPrice: '450', discountPercent: '' }),
      }),
      201,
      orderDetailSchema,
    )
    detail = await json(
      await call('POST', `/api/orders/${orderId}/items`, {
        ...part({ kind: 'labor', laborMode: 'hourly', description: 'Diagnóstico', quantity: '1.5', unitPrice: '400', discountPercent: '0' }),
      }),
      201,
      orderDetailSchema,
    )
    expect(detail.quote.items.map((i) => [i.description, i.kind, i.laborMode, i.amount, i.netAmount])).toEqual([
      ['Balatas delanteras', 'part', null, '700.00', '630.00'],
      ['Cambio de balatas', 'labor', 'fixed', '450.00', '450.00'],
      ['Diagnóstico', 'labor', 'hourly', '600.00', '600.00'],
    ])
    // 630 + 450 + 600 = 1680; IVA 268.80
    expect(detail.quote.totals).toMatchObject({ subtotal: '1750.00', itemDiscounts: '70.00', tax: '268.80', total: '1948.80' })
  })

  it('descuento global en porcentaje o en monto, y quitarlo', async () => {
    detail = await json(await call('PUT', `/api/orders/${orderId}/discount`, { type: 'percent', value: '10' }), 200, orderDetailSchema)
    expect(detail.quote.discount).toEqual({ type: 'percent', value: '10.00' })
    expect(detail.quote.totals).toMatchObject({ orderDiscount: '168.00', taxableAmount: '1512.00', total: '1753.92' })

    detail = await json(await call('PUT', `/api/orders/${orderId}/discount`, { type: 'amount', value: '$100' }), 200, orderDetailSchema)
    expect(detail.quote.totals).toMatchObject({ orderDiscount: '100.00', taxableAmount: '1580.00' })

    detail = await json(await call('PUT', `/api/orders/${orderId}/discount`, { type: 'none' }), 200, orderDetailSchema)
    expect(detail.quote.discount).toEqual({ type: 'none' })
  })

  it('edita y borra partidas; el precio guardado es el de la partida', async () => {
    const [balatas, , diagnostico] = detail.quote.items
    detail = await json(
      await call('PUT', `/api/orders/${orderId}/items/${balatas!.id}`, part({ unitPrice: '380', discountPercent: '0' })),
      200,
      orderDetailSchema,
    )
    expect(detail.quote.items[0]).toMatchObject({ unitPrice: '380.00', netAmount: '760.00' })

    detail = await json(await call('DELETE', `/api/orders/${orderId}/items/${diagnostico!.id}`), 200, orderDetailSchema)
    expect(detail.quote.items.map((i) => i.description)).toEqual(['Balatas delanteras', 'Cambio de balatas'])

    const missing = await call('DELETE', `/api/orders/${orderId}/items/00000000-0000-4000-8000-00000000dead`)
    expect(missing.status).toBe(404)
  })

  it('valida las partidas', async () => {
    const res = await call('POST', `/api/orders/${orderId}/items`, part({ kind: 'labor', quantity: '0', unitPrice: 'mucho' }))
    expect(res.status).toBe(400)
    const { fields } = (await res.json()) as { fields: Record<string, string[]> }
    expect(Object.keys(fields).sort()).toEqual(['quantity', 'unitPrice'])
    const labor = await call('POST', `/api/orders/${orderId}/items`, part({ kind: 'labor', laborMode: null }))
    expect(((await labor.json()) as { fields: object }).fields).toEqual({ laborMode: ['Elige precio fijo o por horas'] })
  })

  it('genera el PDF de la cotización', async () => {
    const res = await call('GET', `/api/orders/${orderId}/quote.pdf`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('content-disposition')).toMatch(/cotizacion-OS-\d{6}\.pdf/)
    const pdf = Buffer.from(await res.arrayBuffer())
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.length).toBeGreaterThan(1000)
  })

  it('el mecánico no tiene acceso', async () => {
    expect((await call('GET', `/api/orders/${orderId}/quote.pdf`, undefined, mechanicCookie)).status).toBe(403)
    expect((await call('POST', `/api/orders/${orderId}/items`, part(), mechanicCookie)).status).toBe(403)
  })

  it('una orden cerrada ya no cambia su cotización', async () => {
    await env.db.execute(`update service_orders set status = 'cancelled' where id = '${orderId}'`)
    expect((await call('POST', `/api/orders/${orderId}/items`, part())).status).toBe(409)
    expect((await call('PUT', `/api/orders/${orderId}/discount`, { type: 'none' })).status).toBe(409)
    // El PDF se sigue pudiendo descargar.
    expect((await call('GET', `/api/orders/${orderId}/quote.pdf`)).status).toBe(200)
  })
})

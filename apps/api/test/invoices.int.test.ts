import {
  csdStatusSchema,
  customerSchema,
  invoiceDraftSchema,
  invoiceListSchema,
  invoiceSchema,
  orderDetailSchema,
  orderHistorySchema,
  orderInvoicesSchema,
  orderSchema,
  partSchema,
  vehicleSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FAKE_CER, FAKE_KEY } from './fake-csd.ts'
import { createFakeInvoicing, CSD_PASSWORD } from './fake-invoicing.ts'
import { ADMIN, createTestEnv, ORIGIN } from './helpers.ts'
import { pdfText } from './pdf-text.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let reception: string
let mechanic: string
let vehicleId: string
let customerId: string
let partId: string
const fake = createFakeInvoicing()

const call = (method: string, path: string, body?: unknown, cookie = admin) => env.request(path, { method, cookie, body })
async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}
const errorOf = async (res: Response) => ({ status: res.status, ...((await res.json()) as { error: string; fields?: Record<string, string[]> }) })

const RECEIVER = { rfc: 'URE180429TM6', legalName: 'Empresa  Ejemplo', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' }
const input = (extra: object = {}) => ({ receiver: RECEIVER, paymentMethod: 'PUE', paymentForm: '03', items: [], ...extra })

/** Orden con una refacción y mano de obra por $928.00, en el estado que se pida. */
async function createOrder(to = 'finished') {
  const order = await json(
    await call('POST', '/api/orders', {
      vehicle: { mode: 'existing', id: vehicleId },
      mileage: 19390,
      fuelLevel: 'half',
      reason: 'Rechina al frenar',
      belongings: ['jack', 'floor_mats', 'side_mirrors'],
      otherBelongings: null,
      damageNotes: 'Rayón en la puerta izquierda',
    }),
    201,
    orderSchema,
  )
  await call('POST', `/api/orders/${order.id}/items`, { kind: 'part', partId, laborMode: null, description: 'Filtro de aceite', quantity: '2', unitPrice: '250', discountPercent: '0' })
  await call('POST', `/api/orders/${order.id}/items`, { kind: 'labor', partId: null, laborMode: 'fixed', description: 'Servicio mecánico', quantity: '1', unitPrice: '300', discountPercent: '0' })
  if (to !== 'reception') {
    const res = await call('POST', `/api/orders/${order.id}/status`, { from: 'reception', to, reason: 'Prueba' })
    expect(res.status, await res.clone().text()).toBe(200)
  }
  return order.id
}
const issue = async (orderId: string, extra: object = {}) =>
  json(await call('POST', `/api/invoices/orders/${orderId}`, input(extra)), 201, invoiceSchema)
const keyed = async (orderId: string) => {
  const { items } = await json(await call('GET', `/api/invoices/orders/${orderId}/draft`), 200, invoiceDraftSchema)
  return items.map((i) => ({ itemId: i.itemId, satProductKey: i.satProductKey ?? '40161513' }))
}

beforeAll(async () => {
  env = await createTestEnv({ invoicing: fake.provider })
  admin = await env.login(ADMIN.email, ADMIN.password)
  for (const role of ['reception', 'mechanic']) {
    await call('POST', '/api/users', { name: role, email: `${role}-inv@x.com`, password: 'secreto-123', role })
  }
  reception = await env.login('reception-inv@x.com', 'secreto-123')
  mechanic = await env.login('mechanic-inv@x.com', 'secreto-123')
  const workshop = (await (await call('GET', '/api/workshop')).json()) as object
  await call('PUT', '/api/workshop', { ...workshop, rfc: 'CACX7605101P8', legalName: 'Taller de Prueba', taxRegime: '612', postalCode: '29000' })
  partId = await env.createPart(admin, { name: 'Filtro de aceite', lastCost: '100' })
  customerId = (await json(await call('POST', '/api/customers', { name: 'Empresa Ejemplo', phone: '5512341234', email: null, rfc: null, address: null, notes: null }), 201, customerSchema)).id
  vehicleId = (
    await json(
      await call('POST', '/api/vehicles', { customerId, plates: 'FAC123A', vin: '3N1CN7AD0KL000001', make: 'Nissan', model: 'Versa', year: 2026, color: 'Blanco', engine: '1.6L', notes: null }),
      201,
      vehicleSchema,
    )
  ).id
})
afterAll(() => env.close())

describe('facturar una orden', () => {
  let orderId: string
  let invoiceId: string

  it('pide la clave del SAT que falta y la aprende', async () => {
    orderId = await createOrder()
    const draft = await json(await call('GET', `/api/invoices/orders/${orderId}/draft`), 200, invoiceDraftSchema)
    expect(draft.items.map((i) => i.satProductKey)).toEqual([null, '78181500'])
    expect(await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input()))).toMatchObject({ status: 400, error: 'Falta la clave del SAT de Filtro de aceite' })

    const invoice = await issue(orderId, { items: await keyed(orderId) })
    invoiceId = invoice.id
    expect(invoice).toMatchObject({ status: 'valid', total: '928.00', test: true, receiver: { legalName: 'EMPRESA EJEMPLO' } })
    expect(invoice.uuid).toMatch(/^AAAAAAAA/)
    expect((await json(await call('GET', `/api/inventory/parts/${partId}`), 200, partSchema)).satProductKey).toBe('40161513')
  })

  it('guarda los datos fiscales del cliente y lo anota en el Historial', async () => {
    expect(await json(await call('GET', `/api/customers/${customerId}`), 200, customerSchema)).toMatchObject({ rfc: 'URE180429TM6', legalName: 'EMPRESA EJEMPLO', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' })
    const history = await json(await call('GET', `/api/orders/${orderId}/history`), 200, orderHistorySchema)
    expect(history.at(-1)).toMatchObject({ action: 'invoice_issued', data: { total: '928.00' } })
  })

  it('no se factura dos veces, ni con dos personas a la vez', async () => {
    expect((await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input()))).status).toBe(409)
    const other = await createOrder()
    const both = await Promise.all([1, 2].map(() => call('POST', `/api/invoices/orders/${other}`, input())))
    expect(both.map((r) => r.status).sort()).toEqual([201, 409])
    expect(fake.list().filter((i) => i.status === 'valid')).toHaveLength(2)
  })

  it('con factura, la orden no regresa ni se cancela, pero sí se entrega', async () => {
    const back = await errorOf(await call('POST', `/api/orders/${orderId}/status`, { from: 'finished', to: 'in_progress', reason: null }))
    expect(back).toMatchObject({ status: 409 })
    expect(back.error).toMatch(/^Ya tiene la factura FAC-\d{6}/)
    expect((await call('POST', `/api/orders/${orderId}/status`, { from: 'finished', to: 'cancelled', reason: 'x', returnItemIds: [] })).status).toBe(409)
    expect((await call('POST', `/api/orders/${orderId}/status`, { from: 'finished', to: 'delivered', reason: 'A crédito' })).status).toBe(200)
    expect((await json(await call('GET', `/api/orders/${orderId}`), 200, orderDetailSchema)).invoice).toMatchObject({ id: invoiceId, status: 'valid' })
  })

  it('descarga el PDF y el XML', async () => {
    const pdf = await call('GET', `/api/invoices/${invoiceId}/pdf`)
    expect(pdf.status).toBe(200)
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    const xml = await call('GET', `/api/invoices/${invoiceId}/xml`)
    expect(xml.headers.get('content-disposition')).toMatch(/attachment; filename="factura-FAC-\d{6}\.xml"/)
    expect(await xml.text()).toContain('EMPRESA EJEMPLO')
  })

  it('el PDF lleva los datos del vehículo, salvo que se pida sin ellos', async () => {
    const textOf = async (id: string) => pdfText(Buffer.from(await (await call('GET', `/api/invoices/${id}/pdf`)).arrayBuffer()))
    const withVehicle = await textOf(invoiceId)
    for (const text of ['FAC123A', '3N1CN7AD0KL000001', 'Nissan', 'KMS', 'Rechina']) expect(withVehicle).toContain(text)

    const without = await textOf((await issue(await createOrder(), { showVehicle: false })).id)
    for (const text of ['FAC123A', '3N1CN7AD0KL000001', 'Nissan', 'KMS']) expect(without).not.toContain(text)
    expect(without).toContain('Rechina')
  })

  it('solo el Administrador la cancela; después se puede volver a facturar con otro folio', async () => {
    expect((await call('POST', `/api/invoices/${invoiceId}/cancel`, { motive: '02' }, reception)).status).toBe(403)
    const cancelled = await json(await call('POST', `/api/invoices/${invoiceId}/cancel`, { motive: '02' }), 200, invoiceSchema)
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelMotive: '02' })
    expect((await call('GET', `/api/invoices/${invoiceId}/pdf`)).status).toBe(200)
    const again = await issue(orderId)
    expect(again.number).toBeGreaterThan(cancelled.number)
    const list = await json(await call('GET', `/api/invoices/orders/${orderId}`), 200, orderInvoicesSchema)
    expect(list.invoices.map((i) => i.status)).toEqual(['valid', 'cancelled'])
  })
})

describe('cuando algo falla', () => {
  it('rechazada: la orden queda libre y se reintenta con el mismo folio', async () => {
    const orderId = await createOrder()
    fake.next.reject = 'El nombre del receptor no coincide con el RFC'
    expect(await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input()))).toMatchObject({ status: 422, error: 'El nombre del receptor no coincide con el RFC' })
    const [failed] = (await json(await call('GET', `/api/invoices/orders/${orderId}`), 200, orderInvoicesSchema)).invoices
    expect(failed).toMatchObject({ status: 'failed', error: 'El nombre del receptor no coincide con el RFC' })
    expect((await json(await call('GET', `/api/orders/${orderId}`), 200, orderDetailSchema)).invoice).toBeNull()
    expect(await issue(orderId)).toMatchObject({ id: failed!.id, number: failed!.number, status: 'valid', error: null })
  })

  it('se pierde la respuesta pero sí se timbró: la recupera sin duplicarla', async () => {
    const orderId = await createOrder()
    const before = fake.list().length
    fake.next.timeout = 'stamped'
    expect((await issue(orderId)).status).toBe('valid')
    expect(fake.list()).toHaveLength(before + 1)
  })

  it('no contesta nadie: queda en proceso, la orden no cambia y al revisar aparece', async () => {
    const orderId = await createOrder()
    const before = fake.list().length
    fake.next.timeout = 'lost'
    const pending = await issue(orderId)
    expect(pending.status).toBe('pending')
    expect((await call('POST', `/api/invoices/orders/${orderId}`, input())).status).toBe(409)
    expect((await call('POST', `/api/orders/${orderId}/status`, { from: 'finished', to: 'in_progress', reason: null })).status).toBe(409)
    expect((await call('GET', `/api/invoices/${pending.id}/pdf`)).status).toBe(409)
    const [a, b] = await Promise.all([1, 2].map(async () => json(await call('POST', `/api/invoices/${pending.id}/refresh`), 200, invoiceSchema)))
    expect([a!.status, b!.status]).toEqual(['valid', 'valid'])
    expect(fake.list()).toHaveLength(before + 1)
    const history = await json(await call('GET', `/api/orders/${orderId}/history`), 200, orderHistorySchema)
    expect(history.filter((e) => e.action === 'invoice_issued')).toHaveLength(1)
  })

  it('no timbra si el total no es el de la orden', async () => {
    const orderId = await createOrder()
    const before = fake.list().length
    fake.next.skew = 500
    expect(await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input()))).toMatchObject({ status: 422, error: 'La factura saldría por $933.00 y la orden es de $928.00: no se timbró' })
    expect(fake.list()).toHaveLength(before)
  })

  it('la cancelación espera al cliente: si no acepta, sigue vigente', async () => {
    const invoice = await issue(await createOrder())
    fake.next.askCustomer = true
    expect((await json(await call('POST', `/api/invoices/${invoice.id}/cancel`, { motive: '03' }), 200, invoiceSchema)).status).toBe('cancel_pending')
    fake.answer(false)
    expect(await json(await call('POST', `/api/invoices/${invoice.id}/refresh`), 200, invoiceSchema)).toMatchObject({ status: 'valid', cancelMotive: null })
    fake.next.askCustomer = true
    await call('POST', `/api/invoices/${invoice.id}/cancel`, { motive: '03' })
    fake.answer(true)
    expect(await json(await call('POST', `/api/invoices/${invoice.id}/refresh`), 200, invoiceSchema)).toMatchObject({ status: 'cancelled', cancelMotive: '03' })
  })
})

describe('certificado de sello digital', () => {
  const upload = (password: string, cookie = admin, cer = FAKE_CER) => {
    const body = new FormData()
    body.set('cer', new Blob([new Uint8Array(cer)]), 'csd.cer')
    body.set('key', new Blob([new Uint8Array(FAKE_KEY)]), 'csd.key')
    body.set('password', password)
    return env.app.request('/api/invoices/certificate', { method: 'PUT', headers: { origin: ORIGIN, cookie }, body })
  }
  const status = async () => json(await call('GET', '/api/invoices/certificate'), 200, csdStatusSchema)

  it('solo el Administrador lo ve y lo sube', async () => {
    expect((await call('GET', '/api/invoices/certificate', undefined, reception)).status).toBe(403)
    expect((await upload(CSD_PASSWORD, reception)).status).toBe(403)
    expect(await status()).toEqual({ ready: true, canUpload: true, certificate: null })
  })

  it('con la clave de prueba no se puede', async () => {
    fake.provider.live = false
    expect((await upload(CSD_PASSWORD)).status).toBe(409)
    expect((await status()).canUpload).toBe(false)
    fake.provider.live = true
  })

  it('dice qué está mal; bien hecho, queda cargado', async () => {
    expect((await errorOf(await upload(CSD_PASSWORD, admin, FAKE_KEY))).fields).toEqual({ cer: ['Ese archivo no es un certificado del SAT'] })
    expect((await upload(CSD_PASSWORD, admin, Buffer.alloc(200 * 1024))).status).toBe(413)
    expect(await errorOf(await upload('otra'))).toMatchObject({ status: 422, error: 'La contraseña no es la de la llave' })
    expect((await status()).certificate).toBeNull()
    expect((await json(await upload(CSD_PASSWORD), 200, csdStatusSchema)).certificate).toMatchObject({ rfc: 'CACX7605101P8' })
    expect((await status()).certificate?.serialNumber).toBe('30001000000500003416')
  })
})

describe('reglas', () => {
  it('solo se factura lo terminado', async () => {
    const orderId = await createOrder('approved')
    expect(await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input()))).toMatchObject({ status: 409, error: 'Se puede facturar cuando la orden esté terminada' })
  })

  it('valida régimen, uso y forma de pago', async () => {
    const orderId = await createOrder()
    const bad = await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input({ receiver: { ...RECEIVER, taxRegime: '612' } })))
    expect(bad.fields).toMatchObject({ 'receiver.taxRegime': ['Ese régimen no es de una empresa'] })
    const ppd = await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input({ paymentMethod: 'PPD' })))
    expect(ppd.fields).toMatchObject({ paymentForm: ['Con PPD la forma de pago es 99 Por definir'] })
  })

  it('sin RFC usa el código postal del taller y no toca los datos del cliente', async () => {
    const orderId = await createOrder()
    const generic = { rfc: 'XAXX010101000', legalName: 'PERSONA SINRFC', taxRegime: '616', postalCode: '04310', cfdiUse: 'S01' }
    expect((await errorOf(await call('POST', `/api/invoices/orders/${orderId}`, input({ receiver: generic })))).fields).toHaveProperty(['receiver.postalCode'])
    expect((await issue(orderId, { receiver: { ...generic, postalCode: '29000' } })).status).toBe('valid')
    expect((await json(await call('GET', `/api/customers/${customerId}`), 200, customerSchema)).rfc).toBe('URE180429TM6')
  })

  it('lista por mes y búsqueda; el mecánico no entra', async () => {
    const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date()).slice(0, 7)
    const all = await json(await call('GET', `/api/invoices?month=${month}`), 200, invoiceListSchema)
    expect(all.total).toBeGreaterThan(5)
    // Las de prueba no suman.
    expect(all.amount).toBe('0.00')
    expect((await json(await call('GET', '/api/invoices?q=sinrfc'), 200, invoiceListSchema)).total).toBe(1)
    expect((await json(await call('GET', '/api/invoices?month=2020-01'), 200, invoiceListSchema)).total).toBe(0)
    expect((await call('GET', '/api/invoices', undefined, mechanic)).status).toBe(403)
  })

  it('genera la orden de servicio en PDF', async () => {
    const orderId = await createOrder('reception')
    const res = await call('GET', `/api/orders/${orderId}/order.pdf`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-disposition')).toMatch(/orden-OS-\d{6}\.pdf/)
  })
})

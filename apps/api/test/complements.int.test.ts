import { complementListSchema, customerSchema, invoiceSchema, orderHistorySchema, orderInvoicesSchema, orderPaymentsSchema, orderSchema, paymentComplementSchema, vehicleSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mexicoToday } from '../src/lib/dates.ts'
import type { Mail, Mailer } from '../src/lib/mail.ts'
import { paidAt } from '../src/modules/invoices/complements.ts'
import { createFakeInvoicing } from './fake-invoicing.ts'
import { ADMIN, createTestEnv } from './helpers.ts'
import { pdfText } from './pdf-text.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let cashier: string
let vehicleId: string
const fake = createFakeInvoicing()
const sent: Mail[] = []
let mailFails = false
const mailer: Mailer = {
  async send(mail) {
    if (mailFails) throw new Error('550 no existe')
    sent.push(mail)
  },
}

const call = (method: string, path: string, body?: unknown, cookie = admin) => env.request(`/api${path}`, { method, cookie, body })
async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}
const errorOf = async (res: Response) => ({ status: res.status, ...((await res.json()) as { error: string; fields?: Record<string, string[]> }) })

const RECEIVER = { rfc: 'URE180429TM6', legalName: 'EMPRESA EJEMPLO', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' }

/** Orden entregada a crédito por $1,160.00. */
async function createOrder() {
  const { id } = await json(
    await call('POST', '/orders', { vehicle: { mode: 'existing', id: vehicleId }, mileage: 100, fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null }),
    201,
    orderSchema,
  )
  await call('POST', `/orders/${id}/items`, { kind: 'labor', partId: null, laborMode: 'fixed', description: 'Afinación', quantity: '1', unitPrice: '1000', discountPercent: '0' })
  return id
}
const deliver = (id: string) => call('POST', `/orders/${id}/status`, { from: 'reception', to: 'delivered', reason: 'A crédito' })
const bill = async (orderId: string, paymentMethod: 'PUE' | 'PPD' = 'PPD', extra: object = {}) =>
  json(await call('POST', `/invoices/orders/${orderId}`, { receiver: RECEIVER, paymentMethod, paymentForm: paymentMethod === 'PPD' ? '99' : '03', items: [], ...extra }), 201, invoiceSchema)
async function pay(orderId: string, amount: string, method = 'debit_card') {
  const body = { kind: 'payment', paidOn: mexicoToday(), method, amount, reference: null, notes: null, wantsInvoice: true }
  const { payments } = await json(await call('POST', `/payments/orders/${orderId}`, body), 201, orderPaymentsSchema)
  return payments[0]!.id
}
const post = (paymentId: string, body: object = {}, cookie = admin) => call('POST', `/invoices/complements/payments/${paymentId}`, body, cookie)
const issue = async (paymentId: string) => json(await post(paymentId), 201, paymentComplementSchema)
const cancel = (id: string, cookie = admin) => call('POST', `/invoices/complements/${id}/cancel`, { motive: '02' }, cookie)

/** Orden a crédito facturada en PPD. */
async function credit() {
  const orderId = await createOrder()
  await deliver(orderId)
  return { orderId, invoice: await bill(orderId) }
}

beforeAll(async () => {
  env = await createTestEnv({ invoicing: fake.provider, mailer })
  admin = await env.login(ADMIN.email, ADMIN.password)
  await call('POST', '/users', { name: 'caja', email: 'caja-cp@x.com', password: 'secreto-123', role: 'cashier' })
  cashier = await env.login('caja-cp@x.com', 'secreto-123')
  const workshop = (await (await call('GET', '/workshop')).json()) as object
  await call('PUT', '/workshop', { ...workshop, rfc: 'CACX7605101P8', legalName: 'Taller de Prueba', taxRegime: '612', postalCode: '29000' })
  const customer = await json(await call('POST', '/customers', { name: 'Empresa Ejemplo', phone: '5512341234', email: null, rfc: null, address: null, notes: null }), 201, customerSchema)
  vehicleId = (
    await json(await call('POST', '/vehicles', { customerId: customer.id, plates: 'CPA123A', vin: null, make: 'Nissan', model: 'NP300', year: 2024, color: null, engine: null, notes: null }), 201, vehicleSchema)
  ).id
})
afterAll(() => env.close())

describe('complementos de pago', () => {
  it('uno por cada abono, con lo que se debía y lo que falta', async () => {
    const { orderId, invoice } = await credit()
    const first = await pay(orderId, '500')
    const month = mexicoToday().slice(0, 7)
    const before = await json(await call('GET', `/invoices/complements?month=${month}`), 200, complementListSchema)
    expect(before.missing.find((m) => m.paymentId === first)).toMatchObject({ invoiceNumber: invoice.number, amount: '500.00', legalName: 'EMPRESA EJEMPLO' })

    const a = await json(await post(first, {}, cashier), 201, paymentComplementSchema)
    expect(a).toMatchObject({ status: 'valid', installment: 1, previousBalance: '1160.00', amount: '500.00', paymentForm: '28', invoiceId: invoice.id, test: true })
    const b = await issue(await pay(orderId, '660', 'cash'))
    expect(b).toMatchObject({ installment: 2, previousBalance: '660.00', amount: '660.00', paymentForm: '01', number: a.number + 1 })

    const after = await json(await call('GET', `/invoices/complements?month=${month}`), 200, complementListSchema)
    expect(after.missing.filter((m) => m.orderId === orderId)).toEqual([])
    expect(after.items.map((c) => c.id)).toEqual([b.id, a.id])
    const order = await json(await call('GET', `/invoices/orders/${orderId}`), 200, orderInvoicesSchema)
    expect(order.complements.map((c) => c.number)).toEqual([b.number, a.number])
    const history = await json(await call('GET', `/orders/${orderId}/history`), 200, orderHistorySchema)
    expect(history.at(-1)).toMatchObject({ action: 'complement_issued', data: { number: b.number, invoiceNumber: invoice.number, amount: '660.00' } })

    const pdf = await call('GET', `/invoices/complements/${b.id}/pdf`)
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    const xml = await call('GET', `/invoices/complements/${b.id}/xml`)
    expect(xml.headers.get('content-disposition')).toMatch(/complemento-CP-\d{6}\.xml/)
    expect(await xml.text()).toContain('ImpSaldoInsoluto="0.00"')
  })

  it('lleva el vehículo solo si su factura lo lleva', async () => {
    const textOf = async (showVehicle: boolean) => {
      const orderId = await createOrder()
      await deliver(orderId)
      await bill(orderId, 'PPD', { showVehicle })
      const { id } = await issue(await pay(orderId, '1160'))
      return pdfText(Buffer.from(await (await call('GET', `/invoices/complements/${id}/pdf`)).arrayBuffer()))
    }
    expect(await textOf(true)).toContain('CPA123A')
    expect(await textOf(false)).not.toContain('CPA123A')
  })

  it('el anticipo también lleva el suyo: la factura salió por el total', async () => {
    const orderId = await createOrder()
    const advance = await pay(orderId, '300')
    await deliver(orderId)
    await bill(orderId)
    expect(await issue(advance)).toMatchObject({ installment: 1, previousBalance: '1160.00', amount: '300.00' })
  })

  it('no se hace dos veces, ni con dos personas a la vez, ni si la factura es de una exhibición', async () => {
    const { orderId } = await credit()
    const paymentId = await pay(orderId, '500')
    const both = await Promise.all([post(paymentId), post(paymentId)])
    expect(both.map((r) => r.status).sort()).toEqual([201, 409])
    const now = await createOrder()
    await deliver(now)
    await bill(now, 'PUE')
    expect(await errorOf(await post(await pay(now, '1160')))).toMatchObject({ status: 409, error: 'Este cobro no lleva complemento de pago' })
  })

  it('se cancela del más nuevo al más viejo, antes que el cobro y que la factura', async () => {
    const { orderId, invoice } = await credit()
    const p1 = await pay(orderId, '500')
    const a = await issue(p1)
    const p2 = await pay(orderId, '100')
    const b = await issue(p2)
    expect((await cancel(b.id, cashier)).status).toBe(403)
    expect((await errorOf(await cancel(a.id))).error).toMatch(/^Primero cancela CP-\d{6}, que se hizo después$/)
    expect((await errorOf(await call('POST', `/payments/${p2}/cancel`, { reason: 'Error' }))).error).toMatch(/^Primero cancela su complemento de pago CP-/)
    expect((await errorOf(await call('POST', `/invoices/${invoice.id}/cancel`, { motive: '02' }))).error).toMatch(/^Primero cancela su complemento de pago CP-/)

    expect(await json(await cancel(b.id), 200, paymentComplementSchema)).toMatchObject({ status: 'cancelled', cancelMotive: '02' })
    expect((await call('POST', `/payments/${p2}/cancel`, { reason: 'Error' })).status).toBe(200)
    // El siguiente vuelve a ser el pago 2 de la factura.
    const again = await issue(await pay(orderId, '200'))
    expect(again).toMatchObject({ installment: 2, previousBalance: '660.00' })
    expect(await (await call('GET', `/invoices/complements/${again.id}/xml`)).text()).toContain('NumParcialidad="2"')
  })

  it('rechazado: se reintenta con el mismo folio', async () => {
    const { orderId } = await credit()
    const paymentId = await pay(orderId, '500')
    fake.next.reject = 'El SAT no contesta'
    expect(await errorOf(await post(paymentId))).toMatchObject({ status: 422, error: 'El SAT no contesta' })
    const [failed] = (await json(await call('GET', `/invoices/orders/${orderId}`), 200, orderInvoicesSchema)).complements
    expect(failed).toMatchObject({ status: 'failed', error: 'El SAT no contesta' })
    expect(await issue(paymentId)).toMatchObject({ id: failed!.id, number: failed!.number, status: 'valid', error: null })
  })

  it('en proceso: no deja hacer el siguiente ni cancelar el cobro hasta revisar', async () => {
    const { orderId } = await credit()
    const paymentId = await pay(orderId, '500')
    fake.next.timeout = 'lost'
    const pending = await issue(paymentId)
    expect(pending.status).toBe('pending')
    const next = await pay(orderId, '100')
    expect((await errorOf(await post(next))).error).toMatch(/^Primero revisa cómo quedó CP-/)
    expect((await call('POST', `/payments/${paymentId}/cancel`, { reason: 'x' })).status).toBe(409)
    expect((await json(await call('POST', `/invoices/complements/${pending.id}/refresh`), 200, paymentComplementSchema)).status).toBe('valid')
    expect(await issue(next)).toMatchObject({ installment: 2, previousBalance: '660.00' })
  })

  it('no timbra si en Facturapi se debe otra cantidad', async () => {
    const { orderId } = await credit()
    const paymentId = await pay(orderId, '500')
    const before = fake.list().length
    fake.next.balanceSkew = -10_000
    const refused = await errorOf(await post(paymentId))
    expect(refused.status).toBe(422)
    expect(refused.error).toMatch(/le faltan \$1,060\.00 por pagar y aquí \$1,160\.00: no se timbró$/)
    expect(fake.list()).toHaveLength(before)
  })
})

describe('enviar por correo', () => {
  const email = (path: string, to: string, cookie = admin) => call('POST', `/invoices/${path}/email`, { to }, cookie)

  it('manda la factura y el complemento con PDF y XML, y lo anota', async () => {
    const { orderId, invoice } = await credit()
    const c = await issue(await pay(orderId, '500'))
    const workshop = (await (await call('GET', '/workshop')).json()) as { name: string }
    await call('PUT', '/workshop', { ...workshop, email: 'Taller@Ejemplo.mx' })

    expect((await email(invoice.id, ' Pagos@Empresa.mx ', cashier)).status).toBe(204)
    expect(sent.at(-1)).toMatchObject({ to: 'pagos@empresa.mx', replyTo: 'taller@ejemplo.mx', fromName: workshop.name })
    expect(sent.at(-1)!.subject).toMatch(/^Factura FAC-\d{6} de .* \(prueba, sin validez\)$/)
    expect(sent.at(-1)!.attachments.map((a) => a.filename.replace(/\d+/, 'N'))).toEqual(['factura-FAC-N.pdf', 'factura-FAC-N.xml'])
    expect((sent.at(-1)!.attachments[0]!.content as Buffer).subarray(0, 5).toString()).toBe('%PDF-')

    expect((await email(`complements/${c.id}`, 'otra@empresa.mx')).status).toBe(204)
    expect(sent.at(-1)!.text).toMatch(/el complemento de pago CP-\d{6} por \$500\.00, de la factura FAC-/)
    // Se le guardó el primero; el segundo no lo reemplaza.
    expect(await json(await call('GET', `/customers/${invoice.customerId}`), 200, customerSchema)).toMatchObject({ email: 'pagos@empresa.mx' })
    const history = await json(await call('GET', `/orders/${orderId}/history`), 200, orderHistorySchema)
    expect(history.filter((e) => e.action === 'document_emailed').map((e) => e.data)).toMatchObject([{ kind: 'invoice', to: 'pagos@empresa.mx' }, { kind: 'complement', to: 'otra@empresa.mx' }])
  })

  it('no manda lo cancelado ni a un correo mal escrito, y si falla no dice que se mandó', async () => {
    const { orderId, invoice } = await credit()
    expect((await errorOf(await email(invoice.id, 'sin-arroba'))).fields).toMatchObject({ to: ['Correo inválido'] })
    mailFails = true
    expect(await errorOf(await email(invoice.id, 'a@b.mx'))).toMatchObject({ status: 502 })
    mailFails = false
    const history = await json(await call('GET', `/orders/${orderId}/history`), 200, orderHistorySchema)
    expect(history.some((e) => e.action === 'document_emailed')).toBe(false)
    await call('POST', `/invoices/${invoice.id}/cancel`, { motive: '02' })
    const before = sent.length
    expect((await errorOf(await email(invoice.id, 'a@b.mx'))).status).toBe(409)
    expect(sent).toHaveLength(before)
  })
})

it('la hora del pago es a mediodía, sin pasar de ahora', () => {
  const now = new Date('2026-12-29T15:00:00Z')
  expect(paidAt('2026-12-28', now).toISOString()).toBe('2026-12-28T18:00:00.000Z')
  expect(paidAt('2026-12-29', now)).toEqual(now)
})

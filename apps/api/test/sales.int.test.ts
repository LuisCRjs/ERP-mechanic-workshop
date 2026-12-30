import {
  bankAccountSchema,
  customerSchema,
  invoiceDraftSchema,
  orderDetailSchema,
  orderHistorySchema,
  orderPaymentsSchema,
  orderSchema,
  salesSchema,
  vehicleSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createFakeInvoicing } from './fake-invoicing.ts'
import { ADMIN, createTestEnv } from './helpers.ts'

/*
 * Qué comprobante lleva cada venta: factura si la piden, público en general si
 * entró por terminal o a una cuenta fiscal, y nota de venta lo demás.
 */

let env: Awaited<ReturnType<typeof createTestEnv>>
let admin: string
let cashier: string
let mechanic: string
let vehicleId: string
let fiscalId: string
let personalId: string
const MONTH = '2026-12'

const call = (method: string, path: string, body?: unknown, cookie = admin) => env.request(path, { method, cookie, body })
async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}
const errorOf = async (res: Response) => ({ status: res.status, ...((await res.json()) as { error: string; fields?: Record<string, string[]> }) })

/** Orden de $1,160.00 en el estado que se pida. */
async function newOrder(to: string | null = 'finished', vehicle = vehicleId) {
  const { id } = await json(
    await call('POST', '/api/orders', { vehicle: { mode: 'existing', id: vehicle }, mileage: '1000', fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null }),
    201,
    orderSchema,
  )
  await json(await call('POST', `/api/orders/${id}/items`, { kind: 'labor', laborMode: 'fixed', partId: null, serviceId: null, description: 'Afinación', quantity: '1', unitPrice: '1000', discountPercent: '0' }), 201, orderDetailSchema)
  if (to) await json(await call('POST', `/api/orders/${id}/status`, { from: 'reception', to, reason: to === 'delivered' ? 'A crédito' : null }), 200, orderDetailSchema)
  return id
}
const pay = (id: string, data: object = {}) =>
  call('POST', `/api/payments/orders/${id}`, { kind: 'payment', paidOn: '2026-12-15', method: 'cash', amount: '1160', reference: null, notes: null, wantsInvoice: false, ...data }, cashier)
const paid = async (id: string, data: object = {}) => json(await pay(id, data), 201, orderPaymentsSchema)
const groupOf = async (id: string) => (await json(await call('GET', `/api/orders/${id}`), 200, orderDetailSchema)).saleGroup
const listed = async (id: string, month = MONTH) => {
  const sales = await json(await call('GET', `/api/orders/sales?month=${month}`, undefined, cashier), 200, salesSchema)
  return (['toInvoice', 'public', 'note'] as const).filter((g) => sales[g].some((o) => o.id === id))
}

async function newVehicle(name: string, plates: string) {
  const customer = await json(await call('POST', '/api/customers', { name, phone: '5511223344', email: null, rfc: null, address: null, notes: null }), 201, customerSchema)
  return (await json(await call('POST', '/api/vehicles', { customerId: customer.id, plates, vin: null, make: 'Nissan', model: 'Versa', year: 2020, color: null, engine: null, notes: null }), 201, vehicleSchema)).id
}

beforeAll(async () => {
  env = await createTestEnv({ invoicing: createFakeInvoicing().provider })
  admin = await env.login(ADMIN.email, ADMIN.password)
  for (const role of ['cashier', 'mechanic']) await call('POST', '/api/users', { name: role, email: `${role}-ventas@x.com`, password: 'secreto-123', role })
  cashier = await env.login('cashier-ventas@x.com', 'secreto-123')
  mechanic = await env.login('mechanic-ventas@x.com', 'secreto-123')
  const workshop = (await (await call('GET', '/api/workshop')).json()) as object
  await call('PUT', '/api/workshop', { ...workshop, rfc: 'CACX7605101P8', legalName: 'Taller de Prueba', taxRegime: '612', postalCode: '29000' })
  vehicleId = await newVehicle('Vicente Ventas', 'VEN123A')
})
afterAll(async () => {
  // Las demás pruebas usan la misma base: con cuentas activas, sus transferencias pedirían elegir una.
  for (const { id, ...account } of await json(await call('GET', '/api/payments/accounts'), 200, bankAccountSchema.array())) {
    await json(await call('PUT', `/api/payments/accounts/${id}`, { ...account, active: false }), 200, bankAccountSchema)
  }
  await env.close()
})

describe('cuentas de banco', () => {
  it('sin cuentas registradas, una transferencia se toma como fiscal', async () => {
    const id = await newOrder()
    const { payments } = await paid(id, { method: 'transfer' })
    expect(payments[0]).toMatchObject({ method: 'transfer', account: null })
    expect(await groupOf(id)).toBe('public')
  })

  it('las registra solo el Administrador, sin repetir el nombre', async () => {
    const account = (name: string, fiscal: boolean) => ({ name, fiscal, active: true })
    expect((await call('POST', '/api/payments/accounts', account('Otra', true), cashier)).status).toBe(403)
    fiscalId = (await json(await call('POST', '/api/payments/accounts', account('Banco del taller', true)), 201, bankAccountSchema)).id
    personalId = (await json(await call('POST', '/api/payments/accounts', account('Cuenta personal', false)), 201, bankAccountSchema)).id
    expect(await errorOf(await call('POST', '/api/payments/accounts', account('banco del TALLER', true)))).toMatchObject({ status: 400, fields: { name: ['Ya hay una cuenta con ese nombre'] } })
    expect((await call('PUT', `/api/payments/accounts/${fiscalId}`, account('Cuenta personal', true))).status).toBe(400)
    expect(await json(await call('GET', '/api/payments/accounts', undefined, cashier), 200, bankAccountSchema.array())).toHaveLength(2)
    expect((await call('GET', '/api/payments/accounts', undefined, mechanic)).status).toBe(403)
  })
})

describe('al cobrar', () => {
  it('pregunta si quiere factura y, en transferencia, a qué cuenta cayó', async () => {
    const id = await newOrder()
    expect((await errorOf(await pay(id, { wantsInvoice: null }))).fields).toEqual({ wantsInvoice: ['Elige si quiere factura'] })
    expect((await errorOf(await pay(id, { method: 'transfer' }))).fields).toEqual({ accountId: ['Elige a qué cuenta cayó'] })
    expect((await errorOf(await pay(id, { method: 'card' }))).fields?.method).toBeTruthy()
    const state = await json(await call('GET', `/api/payments/orders/${id}`), 200, orderPaymentsSchema)
    expect(state).toMatchObject({ payments: [], wantsInvoice: null, noteNumber: null })
    // Contestado una vez, los siguientes cobros no lo vuelven a pedir.
    await paid(id, { amount: '500' })
    expect((await paid(id, { amount: '660', wantsInvoice: null })).wantsInvoice).toBe(false)
  })

  it('propone lo que ese cliente contestó la última vez', async () => {
    const vehicle = await newVehicle('Paula Pide', 'PID123A')
    const first = await newOrder('finished', vehicle)
    expect((await json(await call('GET', `/api/payments/orders/${first}`), 200, orderPaymentsSchema)).suggestedInvoice).toBeNull()
    await paid(first, { wantsInvoice: true })
    const second = await newOrder('finished', vehicle)
    expect(await json(await call('GET', `/api/payments/orders/${second}`), 200, orderPaymentsSchema)).toMatchObject({ suggestedInvoice: true, wantsInvoice: null })
  })
})

describe('qué comprobante le toca', () => {
  it('pidió factura: queda por facturar aunque pague en efectivo, sin nota de venta', async () => {
    const id = await newOrder()
    expect(await paid(id, { wantsInvoice: true })).toMatchObject({ wantsInvoice: true, noteNumber: null })
    expect(await groupOf(id)).toBe('to_invoice')
    // Falta hacerla: se ve en cualquier mes.
    expect(await listed(id, '2025-01')).toEqual(['toInvoice'])

    const { items } = await json(await call('GET', `/api/invoices/orders/${id}/draft`), 200, invoiceDraftSchema)
    const receiver = { rfc: 'URE180429TM6', legalName: 'Empresa Ejemplo', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' }
    const res = await call('POST', `/api/invoices/orders/${id}`, { receiver, paymentMethod: 'PUE', paymentForm: '01', items: items.map((i) => ({ itemId: i.itemId, satProductKey: i.satProductKey! })) })
    expect(res.status, await res.clone().text()).toBe(201)
    expect(await groupOf(id)).toBe('invoiced')
    expect(await listed(id)).toEqual([])
  })

  it.each([
    ['terminal', { method: 'debit_card' }, 'public'],
    ['transferencia a la cuenta fiscal', { method: 'transfer', account: 'fiscal' }, 'public'],
    ['transferencia a otra cuenta', { method: 'transfer', account: 'personal' }, 'note'],
    ['efectivo', { method: 'cash' }, 'note'],
  ] as const)('sin factura, con %s', async (_, { method, ...rest }, group) => {
    const id = await newOrder()
    const accountId = 'account' in rest ? (rest.account === 'fiscal' ? fiscalId : personalId) : null
    const { noteNumber } = await paid(id, { method, accountId })
    expect(noteNumber).toBeGreaterThan(0)
    expect(await groupOf(id)).toBe(group)
    expect(await listed(id)).toEqual([group])
    expect(await listed(id, '2026-11')).toEqual([])
  })

  it('pago combinado: con una parte por terminal, toda la venta va a público en general', async () => {
    const id = await newOrder()
    await paid(id, { amount: '1000' })
    expect(await groupOf(id)).toBe('unpaid')
    await paid(id, { amount: '160', method: 'credit_card' })
    expect(await groupOf(id)).toBe('public')
  })

  it('a crédito: se decide cuando termina de pagar', async () => {
    const id = await newOrder('delivered')
    expect(await groupOf(id)).toBe('unpaid')
    expect(await listed(id)).toEqual([])
    await paid(id)
    expect(await groupOf(id)).toBe('note')
  })

  it('anticipo: la nota se hace hasta que el trabajo está terminado', async () => {
    const id = await newOrder(null)
    expect((await paid(id, { amount: '400' })).noteNumber).toBeNull()
    expect(await errorOf(await call('POST', `/api/payments/orders/${id}/note`, undefined, cashier))).toMatchObject({ status: 409 })
    await call('POST', `/api/orders/${id}/status`, { from: 'reception', to: 'finished', reason: null })
    expect((await paid(id, { amount: '760' })).noteNumber).toBeGreaterThan(0)
  })

  it('cambia de opinión: pasa a por facturar y conserva su nota; queda en el Historial', async () => {
    const id = await newOrder()
    const { noteNumber } = await paid(id)
    const after = await json(await call('PUT', `/api/payments/orders/${id}/invoice-choice`, { wantsInvoice: true }, cashier), 200, orderPaymentsSchema)
    expect(after).toMatchObject({ wantsInvoice: true, noteNumber })
    expect(await listed(id)).toEqual(['toInvoice'])
    const history = await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)
    expect(history.filter((e) => e.action === 'invoice_choice').map((e) => e.data)).toEqual(expect.arrayContaining([{ wants: false }, { wants: true }]))
    expect(history.some((e) => e.action === 'sale_note_created')).toBe(true)
  })

  it('cancelar el cobro la saca de su grupo', async () => {
    const id = await newOrder()
    const { payments } = await paid(id)
    await call('POST', `/api/payments/${payments[0]!.id}/cancel`, { reason: 'Error' })
    expect(await groupOf(id)).toBe('unpaid')
    expect(await listed(id)).toEqual([])
  })
})

describe('nota de venta', () => {
  it('folio propio, sin repetirse ni saltarse aunque la pidan dos a la vez', async () => {
    const id = await newOrder()
    const both = await Promise.all([1, 2].map(async () => json(await call('POST', `/api/payments/orders/${id}/note`, undefined, cashier), 201, orderPaymentsSchema)))
    expect(both[0]!.noteNumber).toBe(both[1]!.noteNumber)
    const next = await paid(await newOrder())
    expect(next.noteNumber).toBe(both[0]!.noteNumber! + 1)
  })

  it('se descarga en PDF; el mecánico no', async () => {
    const id = await newOrder()
    expect((await call('GET', `/api/payments/orders/${id}/note.pdf`)).status).toBe(404)
    await paid(id)
    const res = await call('GET', `/api/payments/orders/${id}/note.pdf`, undefined, cashier)
    expect(res.headers.get('content-disposition')).toMatch(/NV-\d{6}\.pdf/)
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    expect((await call('GET', `/api/payments/orders/${id}/note.pdf`, undefined, mechanic)).status).toBe(403)
    expect((await call('GET', `/api/orders/sales?month=${MONTH}`, undefined, mechanic)).status).toBe(403)
  })
})

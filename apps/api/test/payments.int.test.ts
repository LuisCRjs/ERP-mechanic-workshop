import {
  collectionsSchema,
  customerSchema,
  orderDetailSchema,
  orderHistorySchema,
  orderListSchema,
  orderPaymentsSchema,
  orderSchema,
  vehicleSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv } from './helpers.ts'

/*
 * Slice 10: cobros a clientes. Anticipos (cobros antes de terminar), cobros que
 * no pasan del saldo, devoluciones del excedente, entrega a crédito (solo
 * Administrador), cuentas por cobrar y resumen de cobros por forma de pago.
 */

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let cashierCookie: string
let mechanicCookie: string
let vehicleId: string

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

async function error(res: Response, status: number) {
  const body = (await res.json()) as { error: string; fields?: Record<string, string[]> }
  expect(res.status, JSON.stringify(body)).toBe(status)
  return body
}

const call = (method: string, path: string, body?: unknown, cookie = adminCookie) =>
  env.request(path, { method, cookie, body })

async function createUser(role: string, email: string) {
  const res = await call('POST', '/api/users', { name: `Usuario ${role}`, email, password: 'secreto-123', role })
  expect(res.status).toBe(201)
  return env.login(email, 'secreto-123')
}

/** Mano de obra a precio fijo: no mueve el almacén. */
const labor = (unitPrice: string) => ({
  kind: 'labor',
  laborMode: 'fixed',
  partId: null,
  serviceId: null,
  description: 'Mano de obra',
  quantity: '1',
  unitPrice,
  discountPercent: '0',
})

/** Orden nueva con una partida de mano de obra de `price` (sin IVA). */
async function newOrder(price = '1000') {
  const order = await json(
    await call(
      'POST',
      '/api/orders',
      { vehicle: { mode: 'existing', id: vehicleId }, mileage: '1000', fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null },
      receptionCookie,
    ),
    201,
    orderSchema,
  )
  if (price !== '0') await json(await call('POST', `/api/orders/${order.id}/items`, labor(price), receptionCookie), 201, orderDetailSchema)
  return order.id
}

const move = (id: string, from: string, to: string, reason: string | null = null, cookie = receptionCookie) =>
  call('POST', `/api/orders/${id}/status`, { from, to, reason }, cookie)

const collect = (orderId: string, data: Record<string, unknown>, cookie = cashierCookie) =>
  call(
    'POST',
    `/api/payments/orders/${orderId}`,
    { kind: 'payment', paidOn: '2026-12-15', method: 'cash', reference: null, notes: null, wantsInvoice: false, ...data },
    cookie,
  )

const paymentsOf = async (orderId: string) =>
  json(await call('GET', `/api/payments/orders/${orderId}`, undefined, receptionCookie), 200, orderPaymentsSchema)

const getOrder = async (id: string) => json(await call('GET', `/api/orders/${id}`), 200, orderDetailSchema)

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  receptionCookie = await createUser('reception', 'rec-cobros@x.com')
  cashierCookie = await createUser('cashier', 'caja-cobros@x.com')
  mechanicCookie = await createUser('mechanic', 'mec-cobros@x.com')
  const customer = await json(
    await call('POST', '/api/customers', { name: 'Carla Cobros', phone: '5511223344', email: null, rfc: null, address: null, notes: null }),
    201,
    customerSchema,
  )
  const vehicle = await json(
    await call('POST', '/api/vehicles', {
      customerId: customer.id,
      plates: 'COB123A',
      vin: null,
      make: 'Nissan',
      model: 'Versa',
      year: 2020,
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

describe('total y saldo de la orden', () => {
  it('el total guardado sigue a la cotización (partidas y descuento)', async () => {
    const id = await newOrder('1000')
    expect((await getOrder(id)).total).toBe('1160.00')
    await json(await call('POST', `/api/orders/${id}/items`, { ...labor('250.55'), discountPercent: '10' }, receptionCookie), 201, orderDetailSchema)
    const withDiscount = await json(
      await call('PUT', `/api/orders/${id}/discount`, { type: 'amount', value: '33.33' }, receptionCookie),
      200,
      orderDetailSchema,
    )
    expect(withDiscount.total).toBe(withDiscount.quote.totals.total)
    expect(withDiscount.balance).toBe(withDiscount.total)
    const list = await json(await call('GET', `/api/orders?vehicleId=${vehicleId}`), 200, orderListSchema)
    expect(list.items.find((o) => o.id === id)).toMatchObject({ total: withDiscount.total, balance: withDiscount.total })
  })
})

describe('cobros', () => {
  it('anticipo antes de terminar, aunque pase de la cotización; recepción también cobra; el mecánico no', async () => {
    const id = await newOrder('0')
    const advance = await json(await collect(id, { amount: '500' }, receptionCookie), 201, orderPaymentsSchema)
    expect(advance.summary).toMatchObject({ total: '0.00', paid: '500.00', balance: '-500.00' })
    expect(advance.payments[0]).toMatchObject({ kind: 'payment', amount: '500.00', method: 'cash', customer: { name: 'Carla Cobros' } })
    expect((await error(await collect(id, { amount: '10' }, mechanicCookie), 403)).error).toBeTruthy()

    // Se cotiza después: el anticipo queda abonado.
    await json(await call('POST', `/api/orders/${id}/items`, labor('1000'), receptionCookie), 201, orderDetailSchema)
    expect((await getOrder(id)).balance).toBe('660.00')
  })

  it('terminada: no se cobra más del saldo; liquidada ya no se cobra', async () => {
    const id = await newOrder('1000')
    await json(await collect(id, { amount: '160' }), 201, orderPaymentsSchema)
    await json(await move(id, 'reception', 'finished'), 200, orderDetailSchema)

    const over = await error(await collect(id, { amount: '1000.01' }), 400)
    expect(over.fields?.amount?.[0]).toContain('Es más de lo que se debe')
    const paid = await json(await collect(id, { amount: '1000', method: 'credit_card', reference: '4242' }), 201, orderPaymentsSchema)
    expect(paid.summary).toMatchObject({ paid: '1160.00', balance: '0.00' })
    expect((await error(await collect(id, { amount: '1' }), 409)).error).toBe('La orden ya está pagada')
  })

  it('valida importe y fecha', async () => {
    const id = await newOrder('100')
    expect((await error(await collect(id, { amount: '0' }), 400)).fields?.amount).toBeTruthy()
    expect((await error(await collect(id, { amount: '-200' }), 400)).fields?.amount).toEqual(['Importe inválido'])
    expect((await error(await collect(id, { amount: -200 }), 400)).fields?.amount).toEqual(['Importe inválido'])
    expect((await paymentsOf(id)).payments).toHaveLength(0)
    expect((await error(await collect(id, { paidOn: '2099-01-01', amount: '10' }), 400)).fields?.paidOn).toEqual([
      'La fecha no puede ser posterior a hoy',
    ])
  })
})

describe('entrega con saldo pendiente', () => {
  it('solo el Administrador la entrega a crédito, con motivo; queda en cuentas por cobrar hasta liquidarla', async () => {
    const id = await newOrder('1000')
    await json(await collect(id, { amount: '200' }), 201, orderPaymentsSchema)
    await json(await move(id, 'reception', 'finished'), 200, orderDetailSchema)

    const denied = await error(await move(id, 'finished', 'delivered'), 403)
    expect(denied.error).toContain('Falta cobrar $960.00')
    const noReason = await error(await move(id, 'finished', 'delivered', null, adminCookie), 400)
    expect(noReason.fields?.reason).toBeTruthy()

    const delivered = await json(await move(id, 'finished', 'delivered', 'Cliente frecuente, paga el viernes', adminCookie), 200, orderDetailSchema)
    expect(delivered.deliveredAt).not.toBeNull()
    expect(delivered.balance).toBe('960.00')
    const events = await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)
    const deliver = events.find((e) => e.action === 'status_changed' && e.data.to === 'delivered')
    expect(deliver?.action === 'status_changed' && deliver.data.creditBalance).toBe('960.00')

    const receivables = async () => json(await call('GET', '/api/orders/receivables', undefined, cashierCookie), 200, orderSchema.array())
    expect((await receivables()).find((o) => o.id === id)?.balance).toBe('960.00')

    // Se cobra ya entregada: sale de cuentas por cobrar.
    await json(await collect(id, { amount: '960', method: 'transfer' }), 201, orderPaymentsSchema)
    expect((await receivables()).some((o) => o.id === id)).toBe(false)
  })

  it('cobro parcial: queda saldo y ni Caja ni Recepción pueden cerrar la orden, tampoco saltando pasos', async () => {
    const id = await newOrder('67.20') // $77.95 con IVA
    await json(await move(id, 'reception', 'finished'), 200, orderDetailSchema)
    const partial = await json(await collect(id, { amount: '50' }), 201, orderPaymentsSchema)
    expect(partial.summary).toMatchObject({ total: '77.95', paid: '50.00', balance: '27.95' })
    expect(partial.payments[0]?.amount).toBe('50.00')

    for (const cookie of [cashierCookie, receptionCookie]) {
      expect((await error(await move(id, 'finished', 'delivered', 'Ya se lo lleva', cookie), 403)).error).toContain('$27.95')
    }
    expect((await getOrder(id)).status).toBe('finished')

    // Saltando de recepción a entregada con anticipo parcial: también se bloquea.
    const other = await newOrder('67.20')
    await json(await collect(other, { amount: '50' }), 201, orderPaymentsSchema)
    await error(await move(other, 'reception', 'delivered', null, cashierCookie), 403)
    expect((await getOrder(other)).status).toBe('reception')
  })

  it('sin saldo, recepción la entrega sin motivo', async () => {
    const id = await newOrder('100')
    await json(await move(id, 'reception', 'finished'), 200, orderDetailSchema)
    await json(await collect(id, { amount: '116' }), 201, orderPaymentsSchema)
    const delivered = await json(await move(id, 'finished', 'delivered'), 200, orderDetailSchema)
    expect(delivered.status).toBe('delivered')
    // Al reabrirla deja de estar entregada.
    const reopened = await json(await move(id, 'delivered', 'finished', 'Falta un ajuste', adminCookie), 200, orderDetailSchema)
    expect(reopened.deliveredAt).toBeNull()
  })
})

describe('devoluciones y cancelación de cobros', () => {
  it('al cancelar la orden el anticipo queda a favor y se devuelve; a una cancelada no se le cobra', async () => {
    const id = await newOrder('1000')
    await json(await collect(id, { amount: '300' }), 201, orderPaymentsSchema)
    expect((await error(await collect(id, { kind: 'refund', amount: '1' }), 409)).error).toBe(
      'No hay nada que devolverle al cliente',
    )
    await json(await move(id, 'reception', 'cancelled', 'No aceptó la cotización'), 200, orderDetailSchema)
    expect((await paymentsOf(id)).summary).toMatchObject({ billed: '0.00', balance: '-300.00' })

    expect((await error(await collect(id, { amount: '10' }), 409)).error).toContain('cancelada')
    expect((await error(await collect(id, { kind: 'refund', amount: '300.01' }), 400)).fields?.amount?.[0]).toBe(
      'Solo hay $300.00 a favor del cliente',
    )
    const refunded = await json(await collect(id, { kind: 'refund', amount: '300' }, receptionCookie), 201, orderPaymentsSchema)
    expect(refunded.summary).toMatchObject({ paid: '300.00', refunded: '300.00', balance: '0.00' })
  })

  it('solo el Administrador cancela un cobro, con motivo; el saldo se recupera y queda en el historial', async () => {
    const id = await newOrder('100')
    const { payments } = await json(await collect(id, { amount: '116' }), 201, orderPaymentsSchema)
    const paymentId = payments[0]!.id

    await error(await call('POST', `/api/payments/${paymentId}/cancel`, { reason: 'Error' }, cashierCookie), 403)
    await error(await call('POST', `/api/payments/${paymentId}/cancel`, { reason: '' }), 400)
    const after = await json(await call('POST', `/api/payments/${paymentId}/cancel`, { reason: 'Se capturó dos veces' }), 200, orderPaymentsSchema)
    expect(after.summary.balance).toBe('116.00')
    expect(after.payments[0]).toMatchObject({ cancelled: true, cancelReason: 'Se capturó dos veces' })
    await error(await call('POST', `/api/payments/${paymentId}/cancel`, { reason: 'Otra vez' }), 409)

    const actions = (await json(await call('GET', `/api/orders/${id}/history`), 200, orderHistorySchema)).map((e) => e.action)
    expect(actions).toEqual(expect.arrayContaining(['payment_created', 'payment_cancelled']))
  })
})

describe('resumen de cobros', () => {
  it('lista por fecha y suma por forma de pago, sin los cancelados', async () => {
    const day = '2026-03-02'
    const a = await newOrder('1000')
    const b = await newOrder('0')
    await json(await collect(a, { paidOn: day, amount: '500', method: 'cash' }), 201, orderPaymentsSchema)
    await json(await collect(a, { paidOn: day, amount: '200', method: 'credit_card' }), 201, orderPaymentsSchema)
    const { payments } = await json(await collect(b, { paidOn: day, amount: '100', method: 'cash' }), 201, orderPaymentsSchema)
    await json(await move(b, 'reception', 'cancelled', 'Se fue'), 200, orderDetailSchema)
    await json(await collect(b, { paidOn: day, kind: 'refund', amount: '100', method: 'cash' }), 201, orderPaymentsSchema)
    const c = await newOrder('0')
    const extra = await json(await collect(c, { paidOn: day, amount: '999', method: 'transfer' }), 201, orderPaymentsSchema)
    await json(await call('POST', `/api/payments/${extra.payments[0]!.id}/cancel`, { reason: 'Error' }), 200, orderPaymentsSchema)

    const summary = await json(await call('GET', `/api/payments?from=${day}&to=${day}`, undefined, cashierCookie), 200, collectionsSchema)
    expect(summary.payments).toHaveLength(5)
    expect(summary.byMethod.find((m) => m.method === 'cash')).toMatchObject({ collected: '600.00', refunded: '100.00', net: '500.00' })
    expect(summary.byMethod.find((m) => m.method === 'transfer')).toMatchObject({ net: '0.00' })
    expect(summary.total).toEqual({ collected: '800.00', refunded: '100.00', net: '700.00' })
    expect(payments[0]!.orderNumber).toBeGreaterThan(0)

    await error(await call('GET', '/api/payments?from=2024-01-01&to=2026-01-01'), 400)
    await error(await call('GET', '/api/payments', undefined, mechanicCookie), 403)
  })
})

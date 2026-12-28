import { expenseListSchema, expenseSchema, payableSchema, supplierPaymentSchema, supplierSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv, supplierInput } from './helpers.ts'

/*
 * Parte B: gastos. Se registran de contado o a crédito; a crédito son
 * facturas por pagar junto con las entradas, y se pagan igual.
 */

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let cashierCookie: string
let mechanicCookie: string
let gasStation: string
let lathe: string

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

const call = (method: string, path: string, body?: unknown, cookie = adminCookie) => env.request(path, { method, cookie, body })

async function createUser(role: string, email: string) {
  const res = await call('POST', '/api/users', { name: `Usuario ${role}`, email, password: 'secreto-123', role })
  expect(res.status).toBe(201)
  return env.login(email, 'secreto-123')
}

const expenseInput = (supplierId: string, data: Record<string, unknown> = {}) => ({
  supplierId,
  spentOn: '2026-12-10',
  category: 'fuel',
  supplierInvoice: null,
  paymentTerms: 'cash',
  dueOn: null,
  tax: '16',
  cfdiUuid: null,
  notes: null,
  lines: [{ description: 'Gasolina premium 20 L', amount: '100' }],
  ...data,
})

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  receptionCookie = await createUser('reception', 'rec-gastos@x.com')
  cashierCookie = await createUser('cashier', 'caja-gastos@x.com')
  mechanicCookie = await createUser('mechanic', 'mec-gastos@x.com')
  gasStation = (await json(await call('POST', '/api/suppliers', supplierInput({ name: 'Gasolinera' })), 201, supplierSchema)).id
  lathe = (await json(await call('POST', '/api/suppliers', supplierInput({ name: 'Torno Díaz', creditDays: '15' })), 201, supplierSchema)).id
})
afterAll(() => env.close())

describe('registro de gastos', () => {
  it('suma los conceptos más el IVA, da folio y lo registra quien está en mostrador', async () => {
    const e = await json(
      await call(
        'POST',
        '/api/expenses',
        expenseInput(gasStation, {
          lines: [
            { description: 'Gasolina premium 20 L', amount: '425.29' },
            { description: 'Aditivo', amount: '50' },
          ],
          tax: '76.05',
        }),
        receptionCookie,
      ),
      201,
      expenseSchema,
    )
    expect(e).toMatchObject({
      number: 1,
      category: 'fuel',
      subtotal: '475.29',
      tax: '76.05',
      total: '551.34',
      description: 'Gasolina premium 20 L y 1 más',
      supplier: { id: gasStation, name: 'Gasolinera' },
      cancelled: false,
    })
    expect((await call('POST', '/api/expenses', expenseInput(gasStation), mechanicCookie)).status).toBe(403)
    expect((await call('GET', '/api/expenses', undefined, mechanicCookie)).status).toBe(403)
  })

  it('valida conceptos, vencimiento a crédito y que no sea de $0', async () => {
    expect((await call('POST', '/api/expenses', expenseInput(gasStation, { lines: [] }))).status).toBe(400)
    expect((await call('POST', '/api/expenses', expenseInput(gasStation, { paymentTerms: 'credit' }))).status).toBe(400)
    const zero = expenseInput(gasStation, { lines: [{ description: 'Nada', amount: '0' }], tax: '0' })
    expect((await call('POST', '/api/expenses', zero)).status).toBe(400)
  })

  it('no registra dos veces la misma factura (folio fiscal)', async () => {
    const uuid = '11111111-2222-4333-8444-555555555555'
    await json(await call('POST', '/api/expenses', expenseInput(gasStation, { cfdiUuid: uuid })), 201, expenseSchema)
    const again = await call('POST', '/api/expenses', expenseInput(gasStation, { cfdiUuid: uuid }))
    expect(again.status).toBe(409)
    const found = (await (await call('GET', `/api/expenses/by-cfdi/${uuid}`)).json()) as { number: number }
    expect(found.number).toBeGreaterThan(0)
  })

  it('lista por mes con el total por categoría (sin cancelados)', async () => {
    await json(
      await call('POST', '/api/expenses', expenseInput(lathe, { category: 'outsourced_services', spentOn: '2026-11-20', lines: [{ description: 'Rectificar cabeza', amount: '1000' }], tax: '160' })),
      201,
      expenseSchema,
    )
    const dec = await json(await call('GET', '/api/expenses?month=2026-12'), 200, expenseListSchema)
    expect(dec.items.every((i) => i.spentOn.startsWith('2026-12'))).toBe(true)
    expect(dec.summary.byCategory).toEqual([{ category: 'fuel', total: '667.34', count: 2 }])

    const nov = await json(await call('GET', '/api/expenses?month=2026-11&q=cabeza'), 200, expenseListSchema)
    expect(nov.items.map((i) => i.description)).toEqual(['Rectificar cabeza'])
    expect(nov.summary.total).toBe('1160.00')
  })
})

describe('gastos a crédito en Por pagar', () => {
  it('se deben junto con las entradas, se pagan y mientras tengan pagos no se editan ni cancelan', async () => {
    const e = await json(
      await call(
        'POST',
        '/api/expenses',
        expenseInput(lathe, {
          category: 'outsourced_services',
          paymentTerms: 'credit',
          dueOn: '2026-12-25',
          lines: [{ description: 'Torneado de discos', amount: '500' }],
          tax: '80',
        }),
      ),
      201,
      expenseSchema,
    )
    const payables = await json(await call('GET', `/api/suppliers/payables?supplierId=${lathe}`, undefined, cashierCookie), 200, {
      parse: (v: unknown) => payableSchema.array().parse(v),
    })
    expect(payables).toEqual([
      expect.objectContaining({ kind: 'expense', documentId: e.id, documentNumber: e.number, total: '580.00', balance: '580.00', date: '2026-12-10' }),
    ])

    const allocations = (amount: string) => [{ kind: 'expense', documentId: e.id, amount }]
    const body = (amount: string) => ({ supplierId: lathe, paidOn: '2026-12-15', method: 'cash', reference: null, notes: null, allocations: allocations(amount) })
    expect((await call('POST', '/api/suppliers/payments', body('600'), cashierCookie)).status).toBe(400)
    const payment = await json(await call('POST', '/api/suppliers/payments', body('300'), cashierCookie), 201, supplierPaymentSchema)
    expect(payment.allocations).toEqual([{ kind: 'expense', documentId: e.id, documentNumber: e.number, amount: '300.00' }])
    expect((await json(await call('GET', `/api/expenses/${e.id}`), 200, expenseSchema)).paid).toBe('300.00')

    expect((await call('PUT', `/api/expenses/${e.id}`, expenseInput(lathe, { paymentTerms: 'credit', dueOn: '2026-12-25' }))).status).toBe(409)
    expect((await call('POST', `/api/expenses/${e.id}/cancel`, { reason: 'Error' })).status).toBe(409)

    // Sin el pago, ya se puede cancelar; cancelado deja de deberse.
    expect((await call('POST', `/api/suppliers/payments/${payment.id}/cancel`, { reason: 'Se pagó doble' })).status).toBe(200)
    expect((await call('POST', `/api/expenses/${e.id}/cancel`, { reason: 'Error' }, receptionCookie)).status).toBe(403)
    const cancelled = await json(await call('POST', `/api/expenses/${e.id}/cancel`, { reason: 'Error de captura' }), 200, expenseSchema)
    expect(cancelled).toMatchObject({ cancelled: true, cancelReason: 'Error de captura' })
    const after = (await (await call('GET', `/api/suppliers/payables?supplierId=${lathe}`, undefined, cashierCookie)).json()) as unknown[]
    expect(after).toEqual([])
  })

  it('se edita mientras no tenga pagos', async () => {
    const e = await json(await call('POST', '/api/expenses', expenseInput(gasStation)), 201, expenseSchema)
    const edited = await json(
      await call('PUT', `/api/expenses/${e.id}`, expenseInput(gasStation, { category: 'food', lines: [{ description: 'Comida del equipo', amount: '200' }], tax: '0' })),
      200,
      expenseSchema,
    )
    expect(edited).toMatchObject({ category: 'food', total: '200.00', lines: [{ description: 'Comida del equipo', amount: '200.00' }] })
  })
})

describe('pagar y cancelar al mismo tiempo', () => {
  const pay = (kind: string, documentId: string) =>
    call('POST', '/api/suppliers/payments', {
      supplierId: lathe, paidOn: '2026-12-21', method: 'cash', reference: null, notes: null, allocations: [{ kind, documentId, amount: '50.00' }],
    }, cashierCookie)

  /** Gana uno de los dos: nunca queda un pago sobre algo cancelado. */
  async function race(kind: 'receipt' | 'expense', create: () => Promise<{ id: string; cancel: string }>) {
    for (let i = 0; i < 8; i++) {
      const { id, cancel } = await create()
      const [paid, cancelled] = await Promise.all([pay(kind, id), call('POST', cancel, { reason: 'Prueba' })])
      expect([[201, 409], [400, 200]]).toContainEqual([paid.status, cancelled.status])
    }
  }

  it('una entrada', async () => {
    const partId = await env.createPart(adminCookie, { name: 'Pieza carrera' })
    await race('receipt', async () => {
      const { id } = (await (await call('POST', '/api/inventory/receipts', {
        supplierId: lathe, supplierInvoice: null, receivedOn: '2026-12-20', paymentTerms: 'credit', dueOn: '2027-01-20', invoiceTotal: null, notes: null,
        lines: [{ partId, quantity: '1', unitCost: '100' }],
      })).json()) as { id: string }
      expect((await call('POST', `/api/inventory/receipts/${id}/apply`)).status).toBe(200)
      return { id, cancel: `/api/inventory/receipts/${id}/cancel` }
    })
  })

  it('un gasto', async () => {
    await race('expense', async () => {
      const { id } = await json(await call('POST', '/api/expenses', expenseInput(lathe, { paymentTerms: 'credit', dueOn: '2027-01-20' })), 201, expenseSchema)
      return { id, cancel: `/api/expenses/${id}/cancel` }
    })
  })
})

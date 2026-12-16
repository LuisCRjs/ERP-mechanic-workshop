import {
  cfdiMatchSchema,
  partSupplierSchema,
  payableSchema,
  receiptSchema,
  supplierListSchema,
  supplierPaymentSchema,
  supplierSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv, supplierInput } from './helpers.ts'

/*
 * Slice 9a: catálogo de proveedores, entradas a crédito como facturas por
 * pagar, pagos repartidos entre facturas y costo por proveedor.
 */

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let cashierCookie: string
let mechanicCookie: string
let partA: string
let partB: string

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

const call = (method: string, path: string, body?: unknown, cookie = adminCookie) =>
  env.request(path, { method, cookie, body })

async function createUser(role: string, email: string) {
  const res = await call('POST', '/api/users', { name: `Usuario ${role}`, email, password: 'secreto-123', role })
  expect(res.status).toBe(201)
  return env.login(email, 'secreto-123')
}

const newSupplier = async (data: Record<string, unknown>) =>
  json(await call('POST', '/api/suppliers', supplierInput(data), receptionCookie), 201, supplierSchema)

/** Entrada aplicada del proveedor; a crédito si se da `dueOn`. */
async function appliedReceipt(
  supplierId: string,
  lines: { partId: string; quantity: string; unitCost: string }[],
  opts: { dueOn?: string; invoiceTotal?: string; receivedOn?: string; invoice?: string } = {},
) {
  const draft = await json(
    await call(
      'POST',
      '/api/inventory/receipts',
      {
        supplierId,
        supplierInvoice: opts.invoice ?? null,
        receivedOn: opts.receivedOn ?? '2026-12-01',
        paymentTerms: opts.dueOn ? 'credit' : 'cash',
        dueOn: opts.dueOn ?? null,
        invoiceTotal: opts.invoiceTotal ?? null,
        notes: null,
        lines,
      },
      receptionCookie,
    ),
    201,
    receiptSchema,
  )
  return json(await call('POST', `/api/inventory/receipts/${draft.id}/apply`, undefined, receptionCookie), 200, receiptSchema)
}

const payables = async (supplierId: string, open = true) =>
  json(await call('GET', `/api/suppliers/payables?supplierId=${supplierId}&open=${open}`, undefined, cashierCookie), 200, payableSchema.array())

const pay = (supplierId: string, receipts: { receiptId: string; amount: string }[], cookie = cashierCookie) =>
  call(
    'POST',
    '/api/suppliers/payments',
    {
      supplierId,
      paidOn: '2026-12-15',
      method: 'transfer',
      reference: 'SPEI 123',
      notes: null,
      allocations: receipts.map((r) => ({ kind: 'receipt', documentId: r.receiptId, amount: r.amount })),
    },
    cookie,
  )

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  receptionCookie = await createUser('reception', 'rec-prov@x.com')
  cashierCookie = await createUser('cashier', 'caja-prov@x.com')
  mechanicCookie = await createUser('mechanic', 'mec-prov@x.com')
  partA = await env.createPart(adminCookie, { name: 'Amortiguador proveedores' })
  partB = await env.createPart(adminCookie, { name: 'Banda proveedores' })
})
afterAll(() => env.close())

describe('catálogo de proveedores', () => {
  it('alta por mostrador; el nombre y el RFC no se repiten; el mecánico no tiene acceso', async () => {
    const s = await newSupplier({ name: 'Autopartes del Norte', rfc: 'apn010101ab1', creditDays: '30', phone: '81 1234 5678' })
    expect(s).toMatchObject({ rfc: 'APN010101AB1', creditDays: 30, phone: '8112345678', active: true, isCounter: false })

    expect((await call('POST', '/api/suppliers', supplierInput({ name: 'AUTOPARTES DEL NORTE' }))).status).toBe(409)
    const rfc = await call('POST', '/api/suppliers', supplierInput({ name: 'Otro', rfc: 'APN010101AB1' }))
    expect(rfc.status).toBe(409)
    expect(((await rfc.json()) as { fields: Record<string, string[]> }).fields.rfc).toBeDefined()

    expect((await call('GET', '/api/suppliers', undefined, mechanicCookie)).status).toBe(403)
    const found = await json(await call('GET', '/api/suppliers?q=norte', undefined, receptionCookie), 200, supplierListSchema)
    expect(found.items.map((x) => x.name)).toEqual(['Autopartes del Norte'])
  })

  it('Mostrador existe y no se renombra ni se desactiva', async () => {
    const list = await json(await call('GET', '/api/suppliers?q=mostrador'), 200, supplierListSchema)
    const counter = list.items.find((x) => x.isCounter)!
    expect(counter.name).toBe('Mostrador')
    expect((await call('PUT', `/api/suppliers/${counter.id}`, supplierInput({ name: 'Otro nombre' }))).status).toBe(400)
    expect((await call('PUT', `/api/suppliers/${counter.id}`, supplierInput({ name: 'Mostrador', active: false }))).status).toBe(400)
    await json(await call('PUT', `/api/suppliers/${counter.id}`, supplierInput({ name: 'Mostrador', notes: 'Compras sueltas' })), 200, supplierSchema)
  })

  it('una entrada exige proveedor activo; a crédito, fecha de vencimiento', async () => {
    const inactive = await newSupplier({ name: 'Proveedor dado de baja', active: false })
    const base = { supplierInvoice: null, receivedOn: '2026-12-01', invoiceTotal: null, notes: null, lines: [{ partId: partA, quantity: '1', unitCost: '10' }] }
    const res = await call('POST', '/api/inventory/receipts', { ...base, supplierId: inactive.id, paymentTerms: 'cash', dueOn: null })
    expect(res.status).toBe(400)
    const active = await newSupplier({ name: 'Proveedor vigente' })
    expect((await call('POST', '/api/inventory/receipts', { ...base, supplierId: active.id, paymentTerms: 'credit', dueOn: null })).status).toBe(400)
    expect((await call('POST', '/api/inventory/receipts', { ...base, supplierId: active.id, paymentTerms: 'credit', dueOn: '2026-11-01' })).status).toBe(400)
  })
})

describe('cuentas por pagar', () => {
  it('la entrada a crédito queda por pagar: subtotal + IVA, o el total de la factura', async () => {
    const s = await newSupplier({ name: 'Frenos y Más', creditDays: '15' })
    const r1 = await appliedReceipt(s.id, [{ partId: partA, quantity: '2', unitCost: '100' }], { dueOn: '2026-12-16', invoice: 'F-1' })
    expect(r1).toMatchObject({ paymentTerms: 'credit', total: '200.00', purchaseTotal: '232.00' })
    const r2 = await appliedReceipt(s.id, [{ partId: partB, quantity: '1', unitCost: '86.2069' }], { dueOn: '2026-12-31', invoiceTotal: '100.00' })
    expect(r2.purchaseTotal).toBe('100.00')
    // De contado no queda deuda.
    await appliedReceipt(s.id, [{ partId: partA, quantity: '1', unitCost: '50' }])

    const open = await payables(s.id)
    expect(open.map((p) => [p.documentId, p.total, p.balance])).toEqual([
      [r1.id, '232.00', '232.00'],
      [r2.id, '100.00', '100.00'],
    ])
    const supplier = await json(await call('GET', `/api/suppliers/${s.id}`, undefined, cashierCookie), 200, supplierSchema)
    expect(supplier.balance).toBe('332.00')
    // El mecánico no ve saldos (ni entra a proveedores).
    expect((await call('GET', '/api/suppliers/payables', undefined, mechanicCookie)).status).toBe(403)
    expect((await call('GET', '/api/suppliers/payables', undefined, receptionCookie)).status).toBe(403)
  })

  it('pagos parciales repartidos; no se pasa del saldo ni abona a facturas ajenas; vencidas', async () => {
    const s = await newSupplier({ name: 'Llantas Express', creditDays: '30' })
    const other = await newSupplier({ name: 'Otro proveedor de llantas' })
    const old = await appliedReceipt(s.id, [{ partId: partA, quantity: '1', unitCost: '1000' }], { receivedOn: '2026-01-01', dueOn: '2026-01-31' })
    const recent = await appliedReceipt(s.id, [{ partId: partB, quantity: '1', unitCost: '500' }], { receivedOn: '2026-12-10', dueOn: '2027-01-09' })
    const foreign = await appliedReceipt(other.id, [{ partId: partB, quantity: '1', unitCost: '10' }], { dueOn: '2027-01-01' })

    const before = await payables(s.id)
    expect(before.map((p) => p.overdue)).toEqual([true, false])
    let supplier = await json(await call('GET', `/api/suppliers/${s.id}`, undefined, cashierCookie), 200, supplierSchema)
    expect(supplier).toMatchObject({ balance: '1740.00', overdue: '1160.00' })

    expect((await pay(s.id, [{ receiptId: old.id, amount: '2000' }])).status).toBe(400)
    expect((await pay(s.id, [{ receiptId: foreign.id, amount: '1' }])).status).toBe(400)
    expect((await pay(s.id, [{ receiptId: old.id, amount: '0' }])).status).toBe(400)
    expect((await pay(s.id, [{ receiptId: old.id, amount: '100' }], receptionCookie)).status).toBe(403)

    const payment = await json(
      await pay(s.id, [
        { receiptId: old.id, amount: '1160' },
        { receiptId: recent.id, amount: '80' },
      ]),
      201,
      supplierPaymentSchema,
    )
    expect(payment).toMatchObject({ amount: '1240.00', method: 'transfer', cancelled: false })
    expect(payment.allocations.map((a) => [a.documentNumber, a.amount])).toEqual([
      [old.number, '1160.00'],
      [recent.number, '80.00'],
    ])

    const after = await payables(s.id)
    expect(after.map((p) => [p.documentId, p.paid, p.balance])).toEqual([[recent.id, '80.00', '500.00']])
    expect((await payables(s.id, false)).map((p) => p.balance)).toEqual(['0.00', '500.00'])
    supplier = await json(await call('GET', `/api/suppliers/${s.id}`, undefined, cashierCookie), 200, supplierSchema)
    expect(supplier).toMatchObject({ balance: '500.00', overdue: '0.00' })

    const withBalance = await json(await call('GET', '/api/suppliers?withBalance=true&q=express', undefined, cashierCookie), 200, supplierListSchema)
    expect(withBalance.items.map((x) => x.name)).toEqual(['Llantas Express'])
  })

  it('una entrada con pagos no se cancela; al cancelar el pago (solo admin) recupera su saldo', async () => {
    const s = await newSupplier({ name: 'Baterías del Centro' })
    const r = await appliedReceipt(s.id, [{ partId: partA, quantity: '1', unitCost: '100' }], { dueOn: '2027-01-15' })
    const payment = await json(await pay(s.id, [{ receiptId: r.id, amount: '116' }]), 201, supplierPaymentSchema)
    expect(await payables(s.id)).toEqual([])

    const blocked = await call('POST', `/api/inventory/receipts/${r.id}/cancel`, { reason: 'Error' })
    expect(blocked.status).toBe(409)

    expect((await call('POST', `/api/suppliers/payments/${payment.id}/cancel`, { reason: 'Rebotó' }, cashierCookie)).status).toBe(403)
    const cancelled = await json(await call('POST', `/api/suppliers/payments/${payment.id}/cancel`, { reason: 'Rebotó' }), 200, supplierPaymentSchema)
    expect(cancelled).toMatchObject({ cancelled: true, cancelReason: 'Rebotó' })
    expect((await call('POST', `/api/suppliers/payments/${payment.id}/cancel`, { reason: 'Otra vez' })).status).toBe(409)
    expect((await payables(s.id)).map((p) => p.balance)).toEqual(['116.00'])

    await json(await call('POST', `/api/inventory/receipts/${r.id}/cancel`, { reason: 'Error' }), 200, receiptSchema)
    expect(await payables(s.id)).toEqual([])
    const history = await json(await call('GET', `/api/suppliers/${s.id}/payments`, undefined, cashierCookie), 200, supplierPaymentSchema.array())
    expect(history.map((p) => p.cancelled)).toEqual([true])
  })
})

describe('costo por proveedor', () => {
  it('cada entrada aplicada guarda el último costo con ese proveedor; al cancelarla se recalcula', async () => {
    const part = await env.createPart(adminCookie, { name: 'Bomba de agua proveedores' })
    const s1 = await newSupplier({ name: 'Bombas Uno' })
    const s2 = await newSupplier({ name: 'Bombas Dos' })
    await appliedReceipt(s1.id, [{ partId: part, quantity: '1', unitCost: '300' }], { receivedOn: '2026-12-01' })
    const last = await appliedReceipt(s1.id, [{ partId: part, quantity: '1', unitCost: '320' }], { receivedOn: '2026-12-05' })
    await appliedReceipt(s2.id, [{ partId: part, quantity: '1', unitCost: '290' }], { receivedOn: '2026-12-03' })

    const list = async (cookie = receptionCookie) =>
      json(await call('GET', `/api/inventory/parts/${part}/suppliers`, undefined, cookie), 200, partSupplierSchema.array())
    expect((await list()).map((x) => [x.supplier.name, x.lastCost, x.lastReceivedOn])).toEqual([
      ['Bombas Uno', '320.0000', '2026-12-05'],
      ['Bombas Dos', '290.0000', '2026-12-03'],
    ])

    await json(await call('POST', `/api/inventory/receipts/${last.id}/cancel`, { reason: 'Mal capturada' }), 200, receiptSchema)
    expect((await list()).find((x) => x.supplier.id === s1.id)).toMatchObject({ lastCost: '300.0000', lastReceivedOn: '2026-12-01' })
    expect((await call('GET', `/api/inventory/parts/${part}/suppliers`, undefined, mechanicCookie)).status).toBe(403)
  })

  it('clave del proveedor y preferido (uno solo por refacción); se puede quitar', async () => {
    const part = await env.createPart(adminCookie, { name: 'Filtro de aire proveedores' })
    const s1 = await newSupplier({ name: 'Filtros Uno' })
    const s2 = await newSupplier({ name: 'Filtros Dos' })
    const put = (supplierId: string, supplierCode: string | null, preferred: boolean) =>
      call('PUT', `/api/inventory/parts/${part}/suppliers`, { supplierId, supplierCode, preferred }, receptionCookie)

    await json(await put(s1.id, 'FA-100', true), 200, partSupplierSchema.array())
    const both = await json(await put(s2.id, 'X9', true), 200, partSupplierSchema.array())
    expect(both.map((x) => [x.supplier.name, x.supplierCode, x.preferred, x.lastCost])).toEqual([
      ['Filtros Dos', 'X9', true, null],
      ['Filtros Uno', 'FA-100', false, null],
    ])
    const removed = await json(await call('DELETE', `/api/inventory/parts/${part}/suppliers/${s2.id}`, undefined, receptionCookie), 200, partSupplierSchema.array())
    expect(removed.map((x) => x.supplier.name)).toEqual(['Filtros Uno'])
  })
})

describe('entrada desde XML (CFDI)', () => {
  const uuid = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE'

  it('reconoce el proveedor por RFC y cada concepto por su clave o número de parte; aprende la clave', async () => {
    const supplier = await newSupplier({ name: 'Distribuidora XML', rfc: 'DXM010101AA1' })
    const byNumber = await env.createPart(adminCookie, { name: 'Bujía XML', partNumber: 'BKR6E-XML' })
    const unknown = { issuerRfc: 'zzz010101zz9', uuid: null, codes: ['NADA-123'] }
    const none = await json(await call('POST', '/api/inventory/receipts/cfdi-match', unknown, receptionCookie), 200, cfdiMatchSchema)
    expect(none).toMatchObject({ supplier: null, duplicate: null, lines: [{ part: null, matchedBy: null }] })

    const match = (codes: (string | null)[]) =>
      call('POST', '/api/inventory/receipts/cfdi-match', { issuerRfc: 'dxm010101aa1', uuid, codes }, receptionCookie)
    const first = await json(await match(['bkr6e xml', 'PROV-777', null]), 200, cfdiMatchSchema)
    expect(first.supplier?.id).toBe(supplier.id)
    expect(first.lines.map((l) => [l.part?.id ?? null, l.matchedBy])).toEqual([
      [byNumber, 'part_number'],
      [null, null],
      [null, null],
    ])

    // Se captura ligando PROV-777 a mano: la entrada guarda el UUID y la clave queda aprendida.
    const draft = await json(
      await call(
        'POST',
        '/api/inventory/receipts',
        {
          supplierId: supplier.id,
          supplierInvoice: 'A-99',
          receivedOn: '2026-12-14',
          paymentTerms: 'cash',
          dueOn: null,
          invoiceTotal: '116.00',
          cfdiUuid: uuid.toLowerCase(),
          notes: null,
          lines: [{ partId: partA, quantity: '1', unitCost: '100', supplierCode: 'PROV-777' }],
        },
        receptionCookie,
      ),
      201,
      receiptSchema,
    )
    expect(draft.cfdiUuid).toBe(uuid)
    const second = await json(await match(['prov-777']), 200, cfdiMatchSchema)
    expect(second.lines[0]).toMatchObject({ part: { id: partA }, matchedBy: 'supplier_code' })
    expect(second.duplicate).toEqual({ id: draft.id, number: draft.number })

    // La misma factura no se captura dos veces.
    const again = await call(
      'POST',
      '/api/inventory/receipts',
      {
        supplierId: supplier.id,
        supplierInvoice: 'A-99',
        receivedOn: '2026-12-14',
        paymentTerms: 'cash',
        dueOn: null,
        invoiceTotal: null,
        cfdiUuid: uuid,
        notes: null,
        lines: [{ partId: partA, quantity: '1', unitCost: '100' }],
      },
      receptionCookie,
    )
    expect(again.status).toBe(409)
    expect(((await again.json()) as { error: string }).error).toMatch(/ya se capturó/)
  })
})

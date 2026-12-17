import {
  creditNoteMatchSchema,
  creditNoteSchema,
  creditNoteSummarySchema,
  partSchema,
  payableSchema,
  receiptSchema,
  returnableLineSchema,
  supplierSchema,
} from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AiClient, MatchReturnsRequest } from '../src/modules/ai/client.ts'
import { ADMIN, createTestEnv, supplierInput } from './helpers.ts'

/*
 * Captura de facturas con IA, parte C: notas de crédito del proveedor. Restan
 * lo que se debe (se abonan a facturas o quedan a favor) y las devoluciones
 * sacan las piezas del almacén. El modelo de IA es falso.
 */

let lastAiRequest: MatchReturnsRequest | null = null
const fakeAi: AiClient = {
  readInvoicePdf: async () => {
    throw new Error('no usado')
  },
  proposeLines: async () => [],
  matchReturns: async (request) => {
    lastAiRequest = request
    // "DEVOLUCION AMORTIGUADOR" → la pieza con ese nombre; lo demás, descuento. Una pieza inventada (99) se descarta.
    return request.lines.map((l, index) => {
      if (/AMORTIGUADOR/.test(l.description)) {
        const candidate = request.candidates.findIndex((c) => /Amortiguador/i.test(c.name))
        return { index, kind: 'return' as const, candidate, warnings: [], confidence: 'high' as const }
      }
      if (/INVENTADA/.test(l.description)) return { index, kind: 'return' as const, candidate: 99, warnings: [], confidence: 'high' as const }
      return { index, kind: 'discount' as const, candidate: null, warnings: [], confidence: 'high' as const }
    })
  },
}

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let cashierCookie: string
let receptionCookie: string
let supplierId: string
let otherSupplierId: string
let shock: string
let belt: string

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

let uuidCounter = 0
const newUuid = () => `AAAAAAAA-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`

/** Entrada aplicada; a crédito si se da `dueOn`. */
async function appliedReceipt(
  supplier: string,
  lines: { partId: string; quantity: string; unitCost: string }[],
  opts: { dueOn?: string; invoiceTotal?: string; cfdiUuid?: string } = {},
) {
  const draft = await json(
    await call(
      'POST',
      '/api/inventory/receipts',
      {
        supplierId: supplier,
        supplierInvoice: null,
        receivedOn: '2026-12-01',
        paymentTerms: opts.dueOn ? 'credit' : 'cash',
        dueOn: opts.dueOn ?? null,
        invoiceTotal: opts.invoiceTotal ?? null,
        cfdiUuid: opts.cfdiUuid ?? null,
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

const stockOf = async (partId: string) => (await json(await call('GET', `/api/inventory/parts/${partId}`), 200, partSchema)).stock

const payableOf = async (receiptId: string) =>
  (await json(await call('GET', `/api/suppliers/payables?supplierId=${supplierId}&open=false`, undefined, cashierCookie), 200, payableSchema.array())).find(
    (p) => p.documentId === receiptId,
  )!

const noteInput = (data: Record<string, unknown> = {}) => ({
  supplierId,
  issuedOn: '2026-12-10',
  supplierInvoice: 'NC-77',
  cfdiUuid: null,
  tax: '16',
  notes: null,
  lines: [{ kind: 'discount', description: 'Bonificación por volumen', amount: '100' }],
  allocations: [],
  ...data,
})

const createNote = (data: Record<string, unknown> = {}, cookie = cashierCookie) => call('POST', '/api/suppliers/credit-notes', noteInput(data), cookie)

beforeAll(async () => {
  env = await createTestEnv({ ai: fakeAi })
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  cashierCookie = await createUser('cashier', 'caja-nc@x.com')
  receptionCookie = await createUser('reception', 'rec-nc@x.com')
  supplierId = (await json(await call('POST', '/api/suppliers', supplierInput({ name: 'Refaccionaria NC', rfc: 'RNC010101AB1', creditDays: '30' })), 201, supplierSchema)).id
  otherSupplierId = (await json(await call('POST', '/api/suppliers', supplierInput({ name: 'Otro proveedor NC' })), 201, supplierSchema)).id
  shock = await env.createPart(adminCookie, { name: 'Amortiguador delantero NC', partNumber: 'KYB-334' })
  belt = await env.createPart(adminCookie, { name: 'Banda de accesorios NC' })
})
afterAll(() => env.close())

describe('nota de crédito: descuento', () => {
  it('resta de la factura a la que se abona; lo demás queda a favor del taller', async () => {
    const receipt = await appliedReceipt(supplierId, [{ partId: belt, quantity: '10', unitCost: '100' }], { dueOn: '2026-12-31' })
    expect((await payableOf(receipt.id)).balance).toBe('1160.00')

    const note = await json(
      await createNote({ allocations: [{ kind: 'receipt', documentId: receipt.id, amount: '50' }] }),
      201,
      creditNoteSchema,
    )
    expect(note).toMatchObject({ number: 1, subtotal: '100.00', tax: '16.00', total: '116.00', applied: '50.00', available: '66.00' })
    expect(await payableOf(receipt.id)).toMatchObject({ paid: '0.00', credited: '50.00', balance: '1110.00' })
    expect((await json(await call('GET', `/api/suppliers/${supplierId}`, undefined, cashierCookie), 200, supplierSchema)).credit).toBe('66.00')

    // Se aplica después lo que queda a favor; no pasa de lo que queda ni del saldo de la factura.
    const tooMuch = await call('POST', `/api/suppliers/credit-notes/${note.id}/apply`, { allocations: [{ kind: 'receipt', documentId: receipt.id, amount: '70' }] }, cashierCookie)
    expect(tooMuch.status).toBe(400)
    const applied = await json(
      await call('POST', `/api/suppliers/credit-notes/${note.id}/apply`, { allocations: [{ kind: 'receipt', documentId: receipt.id, amount: '66' }] }, cashierCookie),
      200,
      creditNoteSchema,
    )
    expect(applied).toMatchObject({ applied: '116.00', available: '0.00' })
    expect(applied.allocations).toHaveLength(2)
    expect((await payableOf(receipt.id)).balance).toBe('1044.00')

    // Un pago no puede cubrir lo que ya restó la nota.
    const pay = await call(
      'POST',
      '/api/suppliers/payments',
      { supplierId, paidOn: '2026-12-15', method: 'cash', reference: null, notes: null, allocations: [{ kind: 'receipt', documentId: receipt.id, amount: '1160' }] },
      cashierCookie,
    )
    expect(pay.status).toBe(400)

    // Una entrada con notas abonadas no se cancela.
    expect((await call('POST', `/api/inventory/receipts/${receipt.id}/cancel`, { reason: 'error' })).status).toBe(409)
  })

  it('no se abona a facturas de otro proveedor ni pasa del total; folio fiscal único; recepción no registra', async () => {
    const foreign = await appliedReceipt(otherSupplierId, [{ partId: belt, quantity: '1', unitCost: '100' }], { dueOn: '2026-12-31' })
    const res = await createNote({ allocations: [{ kind: 'receipt', documentId: foreign.id, amount: '10' }] })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { fields: Record<string, string[]> }).fields['allocations.0.amount']).toBeDefined()

    const own = await appliedReceipt(supplierId, [{ partId: belt, quantity: '10', unitCost: '100' }], { dueOn: '2026-12-31' })
    expect((await createNote({ allocations: [{ kind: 'receipt', documentId: own.id, amount: '200' }] })).status).toBe(400)

    const uuid = newUuid()
    expect((await createNote({ cfdiUuid: uuid })).status).toBe(201)
    expect((await createNote({ cfdiUuid: uuid })).status).toBe(409)

    expect((await createNote({}, receptionCookie)).status).toBe(403)
  })

  it('al cancelarla (solo admin, con motivo) la factura recupera el saldo', async () => {
    const receipt = await appliedReceipt(supplierId, [{ partId: belt, quantity: '1', unitCost: '500' }], { dueOn: '2026-12-31' })
    const note = await json(await createNote({ allocations: [{ kind: 'receipt', documentId: receipt.id, amount: '116' }] }), 201, creditNoteSchema)
    expect((await payableOf(receipt.id)).balance).toBe('464.00')

    expect((await call('POST', `/api/suppliers/credit-notes/${note.id}/cancel`, { reason: 'Mal capturada' }, cashierCookie)).status).toBe(403)
    const cancelled = await json(await call('POST', `/api/suppliers/credit-notes/${note.id}/cancel`, { reason: 'Mal capturada' }), 200, creditNoteSchema)
    expect(cancelled).toMatchObject({ cancelled: true, available: '0.00', cancelReason: 'Mal capturada' })
    expect((await payableOf(receipt.id)).balance).toBe('580.00')
    expect((await call('POST', `/api/suppliers/credit-notes/${note.id}/apply`, { allocations: [{ kind: 'receipt', documentId: receipt.id, amount: '1' }] }, cashierCookie)).status).toBe(409)
  })
})

describe('nota de crédito: devolución de piezas', () => {
  it('saca del almacén al costo de la entrada; no devuelve más de lo que entró; al cancelar regresan', async () => {
    const receipt = await appliedReceipt(supplierId, [{ partId: shock, quantity: '4', unitCost: '800' }])
    expect(await stockOf(shock)).toBe('4.000')

    const returnable = await json(await call('GET', `/api/inventory/receipts/${receipt.id}/returnable`, undefined, cashierCookie), 200, returnableLineSchema.array())
    expect(returnable).toEqual([expect.objectContaining({ part: expect.objectContaining({ id: shock }), received: '4.000', returned: '0.000', available: '4.000', unitCost: '800.0000' })])

    const returnLine = (quantity: string) => ({ kind: 'return', description: 'Devolución amortiguador', amount: '1600', receiptId: receipt.id, partId: shock, quantity })
    const tooMany = await createNote({ lines: [returnLine('5')], tax: '256' })
    expect(tooMany.status).toBe(400)
    expect(((await tooMany.json()) as { fields: Record<string, string[]> }).fields['lines.0.quantity']).toBeDefined()

    // A una entrada de contado no hay qué abonar: todo queda a favor.
    const note = await json(await createNote({ lines: [returnLine('2')], tax: '256' }), 201, creditNoteSchema)
    expect(note).toMatchObject({ total: '1856.00', applied: '0.00', available: '1856.00' })
    expect(note.lines[0]).toMatchObject({ kind: 'return', quantity: '2.000', part: { id: shock }, receipt: { id: receipt.id } })
    expect(await stockOf(shock)).toBe('2.000')

    const after = await json(await call('GET', `/api/inventory/receipts/${receipt.id}/returnable`, undefined, cashierCookie), 200, returnableLineSchema.array())
    expect(after[0]).toMatchObject({ returned: '2.000', available: '2.000' })

    // Con piezas devueltas, la entrada no se cancela.
    expect((await call('POST', `/api/inventory/receipts/${receipt.id}/cancel`, { reason: 'error' })).status).toBe(409)

    await json(await call('POST', `/api/suppliers/credit-notes/${note.id}/cancel`, { reason: 'No se devolvieron' }), 200, creditNoteSchema)
    expect(await stockOf(shock)).toBe('4.000')
  })

  it('la devolución debe ser de una entrada del mismo proveedor', async () => {
    const foreign = await appliedReceipt(otherSupplierId, [{ partId: shock, quantity: '1', unitCost: '800' }])
    const res = await createNote({ lines: [{ kind: 'return', description: 'Devolución', amount: '800', receiptId: foreign.id, partId: shock, quantity: '1' }] })
    expect(res.status).toBe(400)
  })
})

describe('reconocer la nota desde el CFDI', () => {
  it('liga la factura relacionada; reconoce por número de parte y la IA propone solo entre las piezas de la entrada', async () => {
    const related = newUuid()
    const receipt = await appliedReceipt(
      supplierId,
      [
        { partId: shock, quantity: '2', unitCost: '800' },
        { partId: belt, quantity: '3', unitCost: '100' },
      ],
      { dueOn: '2026-12-31', cfdiUuid: related },
    )
    lastAiRequest = null
    const match = await json(
      await call(
        'POST',
        '/api/suppliers/credit-notes/match',
        {
          issuerRfc: 'RNC010101AB1',
          uuid: newUuid(),
          relatedUuids: [related],
          lines: [
            { code: 'KYB334', description: 'DEV AMORT', quantity: '5', unitCost: '800' },
            { code: null, description: 'DESCUENTO PRONTO PAGO', quantity: '1', unitCost: '50' },
            { code: null, description: 'DEVOLUCION PIEZA INVENTADA', quantity: '1', unitCost: '10' },
          ],
        },
        cashierCookie,
      ),
      200,
      creditNoteMatchSchema,
    )
    expect(match.supplier?.id).toBe(supplierId)
    expect(match.duplicate).toBeNull()
    expect(match.related).toEqual([{ kind: 'receipt', documentId: receipt.id, documentNumber: receipt.number }])
    // Por número de parte (sin guión), con la cantidad topada a lo que entró y aviso.
    expect(match.lines[0]).toMatchObject({ kind: 'return', partId: shock, receiptId: receipt.id, quantity: '2.000', matchedBy: 'part_number' })
    expect(match.lines[0]!.warnings[0]).toMatch(/solo quedan 2/)
    expect(match.lines[1]).toMatchObject({ kind: 'discount', matchedBy: null })
    // La IA eligió una pieza que no existe: se descarta y se pide elegirla.
    expect(match.lines[2]).toMatchObject({ kind: 'return', partId: null, matchedBy: null })
    expect(match.lines[2]!.warnings.join(' ')).toMatch(/elígela/)
    // A la IA solo le llegan los conceptos sin reconocer y las piezas de la entrada.
    expect(lastAiRequest!.lines.map((l) => l.description)).toEqual(['DESCUENTO PRONTO PAGO', 'DEVOLUCION PIEZA INVENTADA'])
    expect(lastAiRequest!.candidates.map((c) => c.name).sort()).toEqual(['Amortiguador delantero NC', 'Banda de accesorios NC'])
  })

  it('reconoce la nota ya registrada y el proveedor desconocido', async () => {
    const uuid = newUuid()
    const note = await json(await createNote({ cfdiUuid: uuid }), 201, creditNoteSchema)
    const body = (rfc: string) => ({ issuerRfc: rfc, uuid, relatedUuids: [], lines: [{ code: null, description: 'BONIFICACION', quantity: '1', unitCost: '100' }] })
    const dup = await json(await call('POST', '/api/suppliers/credit-notes/match', body('RNC010101AB1'), cashierCookie), 200, creditNoteMatchSchema)
    expect(dup.duplicate).toEqual({ id: note.id, number: note.number })
    const unknown = await json(await call('POST', '/api/suppliers/credit-notes/match', body('XYZ010101AB1'), cashierCookie), 200, creditNoteMatchSchema)
    expect(unknown).toMatchObject({ supplier: null, lines: [{ kind: 'discount' }] })
  })

  it('lista las notas; con `open` solo las que tienen saldo a favor', async () => {
    const all = await json(await call('GET', `/api/suppliers/credit-notes?supplierId=${supplierId}`, undefined, cashierCookie), 200, creditNoteSummarySchema.array())
    const open = await json(await call('GET', `/api/suppliers/credit-notes?supplierId=${supplierId}&open=true`, undefined, cashierCookie), 200, creditNoteSummarySchema.array())
    expect(all.length).toBeGreaterThan(open.length)
    expect(open.every((n) => !n.cancelled && Number(n.available) > 0)).toBe(true)
  })
})

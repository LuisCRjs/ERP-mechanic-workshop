import { brandSchema, categorySchema, partProposalsSchema, purchaseDocumentSchema } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AiClient, ProposeLinesRequest } from '../src/modules/ai/client.ts'
import { ADMIN, createTestEnv, ORIGIN } from './helpers.ts'

/*
 * Captura de facturas con IA (parte A): leer el PDF y proponer qué es cada
 * concepto, ligado al catálogo. El modelo es falso: aquí se prueba lo que hace el ERP.
 */

let lastRequest: ProposeLinesRequest | null = null
const fakeAi: AiClient = {
  readInvoicePdf: async () => ({
    type: 'I',
    uuid: null,
    invoice: 'B-200',
    issuedOn: '2026-12-04',
    issuer: { rfc: 'PRV010101AA1', name: 'REFACCIONES DE PRUEBA' },
    receiverRfc: null,
    total: 1154,
    relatedUuids: [],
    lines: [{ code: '96596', description: 'BUJIA NGK VIRTUS', quantity: 4, unitCost: 74.137931, unit: 'Pieza', satUnitKey: 'H87', satProductKey: '26101732' }],
  }),
  proposeLines: async (request) => {
    lastRequest = request
    return [
      {
        index: 0,
        kind: 'part',
        name: 'BUJIA',
        brand: 'NGK',
        partNumber: '96596',
        supplierCode: '96596',
        category: 'Bujías',
        unit: 'piece',
        expenseCategory: null,
        applications: [{ make: 'Volkswagen', model: 'Virtus', yearFrom: null, yearTo: null, engine: '1.6' }],
        warnings: [],
        confidence: 'high',
      },
      {
        index: 1,
        kind: 'expense',
        name: 'GASOLINA PREMIUM',
        brand: null,
        partNumber: 'INVENTADO123',
        supplierCode: null,
        category: 'Bujías',
        unit: 'liter',
        expenseCategory: 'fuel',
        applications: [],
        warnings: [],
        confidence: 'high',
      },
    ]
  },
  matchReturns: async () => [],
}

let env: Awaited<ReturnType<typeof createTestEnv>>
let cookie: string

beforeAll(async () => {
  env = await createTestEnv({ ai: fakeAi })
  cookie = await env.login(ADMIN.email, ADMIN.password)
})
afterAll(async () => env.close())

const call = (method: string, path: string, body?: unknown) => env.request(path, { method, cookie, body })

async function uploadPdf(file: File) {
  const form = new FormData()
  form.set('file', file)
  return env.app.request('/api/inventory/receipts/read-pdf', { method: 'POST', headers: { origin: ORIGIN, cookie }, body: form })
}

describe('propuestas de la IA', () => {
  it('liga la propuesta a la marca, la categoría y la refacción que ya existen', async () => {
    const brand = brandSchema.parse(await (await call('POST', '/api/inventory/brands', { name: 'NGK', priority: 0 })).json())
    const category = categorySchema.parse(await (await call('POST', '/api/inventory/categories', { name: 'Bujías', satProductKey: null })).json())
    const partId = await env.createPart(cookie, { name: 'BUJIA', partNumber: '96596', brandId: brand.id })

    const res = await call('POST', '/api/inventory/receipts/propose', {
      issuer: { rfc: 'PRV010101AA1', name: 'REFACCIONES DE PRUEBA' },
      lines: [
        { code: '96596', description: 'BUJIA NGK VIRTUS', unit: 'Pieza', satUnitKey: 'H87', satProductKey: '26101732' },
        { code: null, description: 'PREMIUM (Despacho 9295398-0)', unit: 'Litro', satUnitKey: 'LTR', satProductKey: '15101515' },
      ],
    })
    expect(res.status).toBe(200)
    const { proposals } = partProposalsSchema.parse(await res.json())

    expect(proposals[0]).toMatchObject({
      kind: 'part',
      brandId: brand.id,
      categoryId: category.id,
      categoryName: 'Bujías',
      partNumber: '96596',
      existingPart: { id: partId },
      applications: [{ make: 'Volkswagen', model: 'Virtus' }],
    })
    // Gasto: sin categoría de refacciones, y el número inventado se quita con aviso.
    expect(proposals[1]).toMatchObject({ kind: 'expense', expenseCategory: 'fuel', categoryName: null, partNumber: null, existingPart: null })
    expect(proposals[1]!.warnings.join(' ')).toContain('INVENTADO123')
  })

  it('le da al modelo las categorías del taller más las sugeridas, sin repetir', async () => {
    const categories = lastRequest!.categories
    expect(categories.filter((c) => c.toLowerCase() === 'bujías')).toHaveLength(1)
    expect(categories).toContain('Balatas')
  })
})

describe('lectura del PDF', () => {
  it('devuelve el documento con la misma forma que el XML', async () => {
    const res = await uploadPdf(new File([new Uint8Array([37, 80, 68, 70])], 'factura.pdf', { type: 'application/pdf' }))
    expect(res.status).toBe(200)
    const doc = purchaseDocumentSchema.parse(await res.json())
    expect(doc).toMatchObject({ source: 'pdf', type: 'I', total: '1154.00', lines: [{ code: '96596', quantity: '4', unitCost: '74.1379' }] })
  })

  it('rechaza lo que no es PDF', async () => {
    const res = await uploadPdf(new File(['hola'], 'factura.txt', { type: 'text/plain' }))
    expect(res.status).toBe(400)
  })
})

describe('sin IA configurada', () => {
  it('responde 503 y el ERP sigue funcionando sin propuestas', async () => {
    const plain = await createTestEnv()
    const plainCookie = await plain.login(ADMIN.email, ADMIN.password)
    const res = await plain.request('/api/inventory/receipts/propose', {
      method: 'POST',
      cookie: plainCookie,
      body: { issuer: { rfc: 'X', name: null }, lines: [{ code: null, description: 'A', unit: null, satUnitKey: null, satProductKey: null }] },
    })
    expect(res.status).toBe(503)
    await plain.close()
  })
})

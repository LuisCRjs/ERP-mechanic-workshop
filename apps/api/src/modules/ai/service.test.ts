import { describe, expect, it } from 'vitest'
import type { AiClient, LineProposal } from './client.ts'
import { AiUnavailableError } from './client.ts'
import { appearsIn, checkProposal, createAiService } from './service.ts'

const line = (description: string, code: string | null = null) => ({ code, description, unit: null, satUnitKey: null, satProductKey: null })

const proposal = (data: Partial<LineProposal> = {}): LineProposal => ({
  index: 0,
  kind: 'part',
  name: 'bujia',
  brand: 'ngk',
  partNumber: null,
  supplierCode: null,
  category: 'Bujías',
  unit: 'piece',
  expenseCategory: null,
  applications: [],
  warnings: [],
  confidence: 'high',
  ...data,
})

describe('appearsIn', () => {
  it('ignora espacios, guiones y mayúsculas', () => {
    expect(appearsIn('04E905110EBOR', 'BOBINA 04e-905 110 EBOR VIKA')).toBe(true)
    expect(appearsIn('NK3784009', 'TORNILLO RAM 700 / SKU: NK3784009')).toBe(true)
  })
  it('no acepta números alterados ni demasiado cortos', () => {
    expect(appearsIn('7R317664A', '7R3Z 17664 A')).toBe(false)
    expect(appearsIn('X1', 'ACEITE X1')).toBe(false)
  })
})

describe('checkProposal', () => {
  const categories = ['Bujías', 'Balatas']

  it('quita el número que no está en la factura y lo avisa', () => {
    const p = checkProposal(line('BUJIA NGK VIRTUS', '96596'), proposal({ partNumber: '96597' }), categories)
    expect(p.partNumber).toBeNull()
    expect(p.warnings.join(' ')).toContain('96597')
  })

  it('conserva el número que sí está y normaliza nombre, marca y categoría', () => {
    const p = checkProposal(line('BUJIA NGK 96596', '96596'), proposal({ partNumber: '96596', category: 'bujías' }), categories)
    expect(p).toMatchObject({ partNumber: '96596', supplierCode: '96596', name: 'BUJIA', brandName: 'NGK', categoryName: 'Bujías' })
  })

  it('descarta categorías fuera de la lista y no las pone a los gastos', () => {
    expect(checkProposal(line('BUJIA'), proposal({ category: 'Inventada' }), categories).categoryName).toBeNull()
    expect(checkProposal(line('GASOLINA'), proposal({ kind: 'expense', category: 'Bujías' }), categories).categoryName).toBeNull()
  })

  it('descarta años imposibles en las aplicaciones', () => {
    const p = checkProposal(
      line('TORNILLO RAM 700'),
      proposal({ applications: [{ make: 'RAM', model: '700', yearFrom: 21, yearTo: 2024, engine: null }] }),
      categories,
    )
    expect(p.applications).toEqual([{ make: 'RAM', model: '700', yearFrom: null, yearTo: 2024, engine: null }])
  })

  it('sin propuesta, deja el concepto como refacción con duda', () => {
    const p = checkProposal(line('cosa rara', 'X-1'), undefined, categories)
    expect(p).toMatchObject({ kind: 'part', name: 'COSA RARA', supplierCode: 'X-1', confidence: 'low' })
  })
})

describe('createAiService', () => {
  it('sin cliente responde 503 con un mensaje para mostrar', async () => {
    const ai = createAiService({ client: null })
    await expect(ai.proposeLines({ issuer: { rfc: 'X', name: null }, lines: [line('A')], categories: [] })).rejects.toMatchObject({
      status: 503,
    })
  })

  it('convierte los errores del proveedor en 503', async () => {
    const client: AiClient = {
      readInvoicePdf: async () => {
        throw new AiUnavailableError('La IA no quiso procesar este documento')
      },
      proposeLines: async () => [],
      matchReturns: async () => [],
    }
    await expect(createAiService({ client }).readInvoicePdf(new Uint8Array())).rejects.toMatchObject({
      status: 503,
      message: 'La IA no quiso procesar este documento',
    })
  })

  it('normaliza la lectura del PDF: folios, importes y fecha', async () => {
    const client: AiClient = {
      readInvoicePdf: async () => ({
        type: 'E',
        uuid: '11111111-2222-4333-8444-555555555555',
        invoice: ' A-100 ',
        issuedOn: '04/12/2026',
        issuer: { rfc: 'aut010101ab2', name: 'AUTOPARTES DE PRUEBA' },
        receiverRfc: null,
        total: 2195,
        relatedUuids: ['66666666-7777-4888-9999-aaaaaaaaaaaa', 'no es folio'],
        lines: [{ code: '837137', description: ' Cremallera ', quantity: 1, unitCost: 1892.2413, unit: 'Pieza', satUnitKey: 'h87', satProductKey: '25171900' }],
      }),
      proposeLines: async () => [],
      matchReturns: async () => [],
    }
    const doc = await createAiService({ client }).readInvoicePdf(new Uint8Array())
    expect(doc).toMatchObject({
      type: 'E',
      source: 'pdf',
      uuid: '11111111-2222-4333-8444-555555555555',
      invoice: 'A-100',
      issuer: { rfc: 'AUT010101AB2' },
      total: '2195.00',
      relatedUuids: ['66666666-7777-4888-9999-AAAAAAAAAAAA'],
      lines: [{ description: 'Cremallera', quantity: '1', unitCost: '1892.2413', satUnitKey: 'H87' }],
    })
    expect(doc.issuedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('devuelve una propuesta por concepto, en orden, aunque el modelo se salte alguno', async () => {
    const client: AiClient = {
      readInvoicePdf: async () => {
        throw new Error('no usado')
      },
      proposeLines: async () => [proposal({ index: 1, name: 'segunda' })],
      matchReturns: async () => [],
    }
    const result = await createAiService({ client }).proposeLines({
      issuer: { rfc: 'X', name: null },
      lines: [line('PRIMERA'), line('SEGUNDA')],
      categories: ['Bujías'],
    })
    expect(result.map((p) => [p.name, p.confidence])).toEqual([
      ['PRIMERA', 'low'],
      ['SEGUNDA', 'high'],
    ])
  })
})

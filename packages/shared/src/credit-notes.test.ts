import { describe, expect, it } from 'vitest'
import { creditNoteInputSchema, creditNoteTotals, formatCreditNoteNumber, parseCreditNoteNumber } from './credit-notes.ts'

const SUPPLIER = '00000000-0000-4000-8000-000000000001'
const RECEIPT = '00000000-0000-4000-8000-000000000002'
const PART = '00000000-0000-4000-8000-000000000003'

const input = (data: Record<string, unknown> = {}) => ({
  supplierId: SUPPLIER,
  issuedOn: '2026-12-10',
  supplierInvoice: '',
  cfdiUuid: null,
  tax: '16',
  notes: '',
  lines: [{ kind: 'discount', description: 'Bonificación', amount: '100' }],
  allocations: [],
  ...data,
})

const issues = (data: Record<string, unknown>) => {
  const r = creditNoteInputSchema.safeParse(input(data))
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('nota de crédito', () => {
  it('folio NC-000012 de ida y vuelta', () => {
    expect(formatCreditNoteNumber(12)).toBe('NC-000012')
    expect(parseCreditNoteNumber('nc-12')).toBe(12)
    expect(parseCreditNoteNumber('NC000012')).toBe(12)
    expect(parseCreditNoteNumber('GA-1')).toBeNull()
  })

  it('el descuento no lleva pieza; la devolución exige entrada, refacción y cantidad', () => {
    const ok = creditNoteInputSchema.parse(
      input({ lines: [{ kind: 'discount', description: 'X', amount: '10', receiptId: RECEIPT, partId: PART, quantity: '2' }] }),
    )
    expect(ok.lines[0]).toMatchObject({ kind: 'discount', receiptId: null, partId: null, quantity: null })

    expect(issues({ lines: [{ kind: 'return', description: 'Dev', amount: '10', receiptId: null, partId: null, quantity: '' }] })).toMatchObject({
      'lines.0.receiptId': 'Elige la entrada',
      'lines.0.partId': 'Elige la refacción',
      'lines.0.quantity': expect.any(String),
    })
    const ret = creditNoteInputSchema.parse(input({ lines: [{ kind: 'return', description: 'Dev', amount: '10', receiptId: RECEIPT, partId: PART, quantity: '1.5' }] }))
    expect(ret.lines[0]).toMatchObject({ kind: 'return', quantity: '1.500' })
  })

  it('no puede ser de $0 ni abonar más que su total', () => {
    expect(issues({ lines: [{ kind: 'discount', description: 'X', amount: '0' }], tax: '0' })).toHaveProperty('lines')
    expect(issues({ allocations: [{ kind: 'receipt', documentId: RECEIPT, amount: '116.01' }] })).toHaveProperty('allocations')
    expect(issues({ allocations: [{ kind: 'receipt', documentId: RECEIPT, amount: '116' }, { kind: 'expense', documentId: PART, amount: '' }] })).toEqual({})
  })

  it('totales del formulario: lo inválido cuenta 0', () => {
    expect(creditNoteTotals([{ amount: '100' }, { amount: 'abc' }, { amount: '50.5' }], '24.08')).toEqual({ subtotal: 15050, total: 17458 })
  })
})

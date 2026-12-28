import type { Payable } from '@erp/shared'
import { describe, expect, it } from 'vitest'
import { allocatedTotal, distribute } from './allocations'

const payable = (balance: string): Payable => ({
  kind: 'receipt',
  documentId: '00000000-0000-4000-8000-000000000001',
  documentNumber: 1,
  supplier: { id: '00000000-0000-4000-8000-000000000002', name: 'X' },
  supplierInvoice: null,
  date: '2026-12-01',
  dueOn: '2026-12-31',
  total: balance,
  paid: '0.00',
  credited: '0.00',
  balance,
  overdue: false,
})

describe('distribute', () => {
  const list = [payable('1160.00'), payable('580.00')]
  it('reparte de la factura más antigua a la más nueva', () => {
    expect(distribute('1240', list)).toEqual(['1160.00', '80.00'])
    expect(distribute('100.5', list)).toEqual(['100.50', ''])
  })
  it('lee los importes como la API: con comas y signo de pesos', () => {
    expect(distribute('$1,240', list)).toEqual(['1160.00', '80.00'])
    expect(allocatedTotal([{ amount: '1,000' }, { amount: '$20.5' }, { amount: '' }, { amount: 'abc' }])).toBe(102050)
  })
  it('no pasa del saldo total; texto inválido no reparte', () => {
    expect(distribute('5000', list)).toEqual(['1160.00', '580.00'])
    expect(distribute('abc', list)).toEqual(['', ''])
  })
})

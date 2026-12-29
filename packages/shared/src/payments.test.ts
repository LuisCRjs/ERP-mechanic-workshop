import { describe, expect, it } from 'vitest'
import { cashChange, customerPaymentInputSchema, isAdvanceStatus, orderBalance, summarizeCollections } from './payments.ts'

describe('orderBalance', () => {
  it('total − cobros + devoluciones', () => {
    expect(orderBalance({ status: 'finished', total: '1160.00' }, { paid: '1000.00', refunded: '0.00' }).balance).toBe('160.00')
    expect(orderBalance({ status: 'reception', total: '0.00' }, { paid: '500.00', refunded: '0.00' }).balance).toBe('-500.00')
  })

  it('una cancelada no se cobra: todo lo cobrado queda a favor', () => {
    const b = orderBalance({ status: 'cancelled', total: '1160.00' }, { paid: '300.00', refunded: '100.00' })
    expect(b).toMatchObject({ billed: '0.00', balance: '-200.00' })
  })
})

describe('isAdvanceStatus', () => {
  it('anticipo hasta antes de terminar', () => {
    expect(isAdvanceStatus('in_progress')).toBe(true)
    expect(isAdvanceStatus('finished')).toBe(false)
    expect(isAdvanceStatus('delivered')).toBe(false)
    expect(isAdvanceStatus('cancelled')).toBe(false)
  })
})

describe('summarizeCollections', () => {
  it('suma por forma de pago y resta devoluciones; ignora cancelados', () => {
    const { byMethod, total } = summarizeCollections([
      { kind: 'payment', method: 'cash', amount: '100.50', cancelled: false },
      { kind: 'payment', method: 'cash', amount: '50.00', cancelled: true },
      { kind: 'refund', method: 'cash', amount: '20.25', cancelled: false },
      { kind: 'payment', method: 'credit_card', amount: '300.00', cancelled: false },
    ])
    expect(byMethod.map((m) => m.method)).toEqual(['cash', 'credit_card', 'debit_card', 'transfer', 'check'])
    expect(byMethod.find((m) => m.method === 'cash')).toEqual({ method: 'cash', collected: '100.50', refunded: '20.25', net: '80.25' })
    expect(total).toEqual({ collected: '400.50', refunded: '20.25', net: '380.25' })
  })
})

describe('cashChange', () => {
  it('recibido − importe', () => {
    expect(cashChange('$1,000', '843.20')).toBe('156.80')
    expect(cashChange('500', '843.20')).toBe('-343.20')
    expect(cashChange('', '10')).toBeNull()
    expect(cashChange('abc', '10')).toBeNull()
  })
})

describe('customerPaymentInputSchema', () => {
  it('importe mayor que cero', () => {
    const base = { kind: 'payment', paidOn: '2026-12-15', method: 'cash', reference: '', notes: '' }
    expect(customerPaymentInputSchema.safeParse({ ...base, amount: '0' }).success).toBe(false)
    expect(customerPaymentInputSchema.parse({ ...base, amount: '$1,200.5' }).amount).toBe('1200.50')
  })
})

import { describe, expect, it } from 'vitest'
import { isFiscalPayment, monthRange, needsPaymentComplement, saleGroup } from './sales.ts'

const order = (extra: object = {}) => ({ status: 'delivered' as const, total: '1160.00', wantsInvoice: false, invoice: null, ...extra })
const sums = (paid: string, fiscal = '0.00', refunded = '0.00') => ({ paid, refunded, fiscal })

describe('saleGroup', () => {
  it('quien pide factura la recibe, pague como pague y aunque deba', () => {
    expect(saleGroup(order({ wantsInvoice: true }), sums('1160.00'))).toBe('to_invoice')
    expect(saleGroup(order({ wantsInvoice: true }), sums('0.00'))).toBe('to_invoice')
    expect(saleGroup(order({ invoice: { status: 'valid' } }), sums('0.00'))).toBe('invoiced')
  })
  it('sin factura: por terminal o cuenta fiscal va a público en general; lo demás, nota de venta', () => {
    expect(saleGroup(order(), sums('1160.00', '1160.00'))).toBe('public')
    expect(saleGroup(order(), sums('1160.00'))).toBe('note')
  })
  it('pago combinado: con una parte fiscal basta', () => {
    expect(saleGroup(order(), sums('1160.00', '200.00'))).toBe('public')
  })
  it('a crédito se decide al terminar de pagar', () => {
    expect(saleGroup(order(), sums('500.00', '500.00'))).toBe('unpaid')
  })
  it('toda venta pagada tiene grupo aunque no se haya preguntado; lo que no es venta, no', () => {
    expect(saleGroup(order({ wantsInvoice: null }), sums('1160.00'))).toBe('note')
    for (const status of ['reception', 'in_progress', 'cancelled'] as const) expect(saleGroup(order({ status }), sums('1160.00'))).toBeNull()
    expect(saleGroup(order({ total: '0.00' }), sums('0.00'))).toBeNull()
  })
})

describe('isFiscalPayment', () => {
  it('terminal siempre, efectivo nunca, transferencia y cheque según la cuenta', () => {
    expect(isFiscalPayment('credit_card', null)).toBe(true)
    expect(isFiscalPayment('debit_card', null)).toBe(true)
    expect(isFiscalPayment('cash', null)).toBe(false)
    expect(isFiscalPayment('transfer', { fiscal: false })).toBe(false)
    expect(isFiscalPayment('check', { fiscal: true })).toBe(true)
    // No se sabe la cuenta: ante la duda, se factura.
    expect(isFiscalPayment('transfer', null)).toBe(true)
  })
})

it('monthRange llega al último día del mes', () => {
  expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
})

it('el abono posterior a una factura "paga después" necesita complemento de pago', () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 29, h))
  const ppd = [{ status: 'valid', paymentMethod: 'PPD', stampedAt: at(10) }]
  const p = (h: number, extra: object = {}) => ({ kind: 'payment' as const, cancelled: false, createdAt: at(h), ...extra })
  expect(needsPaymentComplement(p(11), ppd)).toBe(true)
  expect(needsPaymentComplement(p(9), ppd)).toBe(false)
  expect(needsPaymentComplement(p(11, { cancelled: true }), ppd)).toBe(false)
  expect(needsPaymentComplement(p(11), [{ ...ppd[0]!, paymentMethod: 'PUE' }])).toBe(false)
})

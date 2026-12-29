import { describe, expect, it } from 'vitest'
import { complementDueOn, nextComplement } from './payment-complements.ts'

const invoice = { id: 'i', orderId: 'o', status: 'valid' as const, paymentMethod: 'PPD' as const, total: '11600.00' }
const pay = (id: string, amount: string, extra: object = {}) => ({ id, orderId: 'o', kind: 'payment' as const, cancelled: false, amount, ...extra })
const done = (paymentId: string, amount: string, status: 'valid' | 'pending' | 'failed' | 'cancelled' = 'valid') => ({ invoiceId: 'i', paymentId, amount, status })

describe('nextComplement', () => {
  it('lleva la cuenta de lo que se debe de la factura', () => {
    expect(nextComplement(pay('a', '5000'), [invoice], [])).toEqual({ invoiceId: 'i', installment: 1, previousBalance: '11600.00', amount: '5000.00', remaining: '6600.00' })
    expect(nextComplement(pay('b', '6600'), [invoice], [done('a', '5000')])).toEqual({ invoiceId: 'i', installment: 2, previousBalance: '6600.00', amount: '6600.00', remaining: '0.00' })
  })

  it('no lo pide dos veces, pero sí después de fallar o cancelarse', () => {
    expect(nextComplement(pay('a', '5000'), [invoice], [done('a', '5000')])).toBeNull()
    expect(nextComplement(pay('a', '5000'), [invoice], [done('a', '5000', 'pending')])).toBeNull()
    for (const status of ['failed', 'cancelled'] as const) expect(nextComplement(pay('a', '5000'), [invoice], [done('a', '5000', status)])).toMatchObject({ installment: 1 })
  })

  it('de un anticipo que pasó del total solo cuenta lo que se debía', () => {
    expect(nextComplement(pay('a', '12000'), [invoice], [])).toMatchObject({ amount: '11600.00', remaining: '0.00' })
    expect(nextComplement(pay('b', '100'), [invoice], [done('a', '11600')])).toBeNull()
  })

  it('no lo llevan las devoluciones, lo cancelado ni las facturas de una exhibición', () => {
    expect(nextComplement(pay('a', '1', { kind: 'refund' }), [invoice], [])).toBeNull()
    expect(nextComplement(pay('a', '1', { cancelled: true }), [invoice], [])).toBeNull()
    expect(nextComplement(pay('a', '1'), [{ ...invoice, paymentMethod: 'PUE' }], [])).toBeNull()
    expect(nextComplement(pay('a', '1'), [{ ...invoice, status: 'cancelled' }], [])).toBeNull()
  })
})

it('vence el día 5 del mes que sigue', () => {
  expect(complementDueOn('2026-01-31')).toBe('2026-02-05')
  expect(complementDueOn('2026-12-29')).toBe('2027-01-05')
})

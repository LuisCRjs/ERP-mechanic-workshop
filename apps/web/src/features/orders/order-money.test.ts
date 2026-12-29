import type { OrderStatus } from '@erp/shared'
import { describe, expect, it } from 'vitest'
import { orderMoney, orderMoneyNote } from './order-money'

const of = (status: OrderStatus, total: string, balance: string) => {
  const order = { status, total, balance }
  const { label, amount } = orderMoney(order)
  return [label, amount, orderMoneyNote(order)]
}

describe('orderMoney', () => {
  it('antes de autorizarse no es una deuda', () => {
    expect(of('quote', '1640.24', '1640.24')).toEqual(['Cotizado', '1640.24', null])
    expect(of('quote', '1640.24', '1140.24')).toEqual(['Cotizado', '1640.24', 'Anticipo $500.00'])
    expect(of('reception', '0.00', '0.00')).toEqual(['Sin cotizar', '0.00', null])
    expect(of('diagnosis', '0.00', '-300.00')).toEqual(['Sin cotizar', '0.00', 'Anticipo $300.00'])
  })
  it('desde que se aprueba, lo que falta se debe', () => {
    expect(of('approved', '1640.24', '1640.24')).toEqual(['Debe', '1640.24', null])
    expect(of('in_progress', '6490.43', '4990.43')).toEqual(['Debe', '4990.43', 'Total $6,490.43'])
    expect(of('delivered', '1640.24', '0.00')).toEqual(['Pagada', '1640.24', null])
    expect(of('finished', '100.00', '-50.00')).toEqual(['A favor del cliente', '50.00', null])
    expect(of('approved', '0.00', '0.00')).toEqual(['Total', '0.00', null])
  })
  it('cancelada no se cobra; si dio dinero, se le devuelve', () => {
    expect(of('cancelled', '1640.24', '0.00')).toEqual(['Cotizado', '1640.24', null])
    expect(of('cancelled', '1640.24', '-500.00')).toEqual(['Falta devolver al cliente', '500.00', null])
  })
})

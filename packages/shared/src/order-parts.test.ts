import { describe, expect, it } from 'vitest'
import { partRequestList, supplierMessage, whatsappUrl } from './order-parts.ts'

describe('piezas de órdenes', () => {
  it('cada pieza está en una sola lista', () => {
    const r = (status: 'ordered' | 'arrived' | 'rejected' | 'cancelled', captured = false, resolution: 'returned' | 'kept' | null = null) =>
      partRequestList({ status, captured, resolution })
    expect([r('ordered'), r('arrived'), r('arrived', true), r('rejected'), r('rejected', true)]).toEqual([
      'to_arrive', 'to_capture', null, 'to_return', 'to_return',
    ])
    expect([r('rejected', false, 'kept'), r('rejected', true, 'kept'), r('rejected', false, 'returned'), r('cancelled')]).toEqual([
      'to_capture', null, null, null,
    ])
  })

  it('arma el mensaje por vehículo y el enlace de WhatsApp', () => {
    const vehicle = { make: 'Nissan', model: 'Versa', year: 2019, plates: 'ABC123A', engine: '1.6' }
    const order = { id: 'o1', number: 1, status: 'approved' as const, vehicle, takenBy: null }
    const part = (name: string, partNumber: string | null) => ({ id: name, code: 'P-1', name, brandName: partNumber && 'Gonher', partNumber, unit: 'piece' as const })
    const text = supplierMessage(
      [
        { order, part: part('Filtro', 'GP-1'), quantity: '1.000' },
        { order, part: part('Bujía', null), quantity: '4.000' },
      ],
      'Taller Uno',
    )
    expect(text).toContain('Nissan Versa 2019 motor 1.6\n- 1 × Filtro (Gonher GP-1)\n- 4 × Bujía\n')
    expect(text).not.toContain('ABC123A')
    expect(whatsappUrl('5512345678', 'a b')).toBe('https://wa.me/525512345678?text=a%20b')
    expect(whatsappUrl(null, 'a')).toBe('https://wa.me/?text=a')
  })
})

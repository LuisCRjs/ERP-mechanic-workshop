import type { Part, Service } from '@erp/shared'
import { describe, expect, it } from 'vitest'
import { itemFromPart, itemFromService, partPrice } from './catalog-item'

const service = (over: Partial<Service>) => ({ id: 's1', name: 'Cambio de balatas', laborMode: 'fixed', price: '450.00', hours: null, ...over }) as Service
const part = { id: 'p1', name: 'Filtro de aceite', brand: { id: 'b1', name: 'Gonher' }, partNumber: 'GP-153', price: '120.00' } as unknown as Part

describe('del catálogo a la partida', () => {
  it('la refacción lleva marca y número en la descripción', () => {
    expect(itemFromPart(part, '2')).toMatchObject({ kind: 'part', partId: 'p1', serviceId: null, description: 'Filtro de aceite Gonher GP-153', quantity: '2', unitPrice: '120.00' })
  })
  it('sin precio en el catálogo queda vacío para escribirlo', () => {
    expect(itemFromPart({ ...part, price: null }, '1').unitPrice).toBe('')
  })
  it('un servicio a precio fijo respeta la cantidad pedida', () => {
    expect(itemFromService(service({}), '300.00', '2')).toMatchObject({ kind: 'labor', serviceId: 's1', quantity: '2', unitPrice: '450.00' })
  })
  it('por horas usa las del servicio y la tarifa; sin tarifa no propone cobrar cero', () => {
    const hourly = service({ laborMode: 'hourly', price: null, hours: '1.5' })
    expect(itemFromService(hourly, '300.00', '2')).toMatchObject({ quantity: '1.5', unitPrice: '300.00' })
    expect(itemFromService(hourly, '0.00', '2').unitPrice).toBe('')
    expect(itemFromService(hourly, undefined, '2').unitPrice).toBe('')
  })
  it('toma el precio de la lista del cliente y, si no hay, el general', () => {
    const p = { ...part, prices: [{ priceListId: 'l1', price: '99.00' }] } as unknown as Part
    expect(partPrice(p, 'l1')).toBe('99.00')
    expect(partPrice(p, 'l2')).toBe('120.00')
  })
})

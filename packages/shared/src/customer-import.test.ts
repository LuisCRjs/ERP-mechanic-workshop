import { describe, expect, it } from 'vitest'
import { cleanCustomerRow, customerNameKey } from './customer-import.ts'

const row = (o: Record<string, string>) => ({
  'Nombre del cliente': 'JUAN  PEREZ ',
  RFC: '',
  Móvil: '',
  Email: '',
  'Término de pago': 'Pago inmediato',
  'Lista de precios - Nombre de la lista': '',
  'Domicilio calle': '',
  'Domicilio número exterior': '',
  'Domicilio localidad': '',
  ...o,
})

describe('cleanCustomerRow', () => {
  it('colapsa espacios y arma la dirección', () => {
    const r = cleanCustomerRow(row({ 'Domicilio calle': 'CALLE 3  ORIENTE', 'Domicilio número exterior': 'sn', 'Domicilio localidad': 'TUXTLA' }))!
    expect(r.customer.name).toBe('JUAN PEREZ')
    expect(r.customer.address).toBe('CALLE 3 ORIENTE S/N, TUXTLA')
    expect(r.customer.notes).toBeNull()
  })

  it('no importa sin nombre', () => {
    expect(cleanCustomerRow(row({ 'Nombre del cliente': ' ' }))).toBeNull()
  })

  it('teléfono válido se guarda en dígitos; incompleto pasa a notas', () => {
    expect(cleanCustomerRow(row({ Móvil: '961 69 336 45' }))!.customer.phone).toBe('9616933645')
    const r = cleanCustomerRow(row({ Móvil: '61 275 37' }))!
    expect(r.customer.phone).toBe('')
    expect(r.customer.notes).toContain('Teléfono original: 61 275 37')
    expect(r.warnings).toHaveLength(1)
  })

  it('con varios correos usa el primero y guarda los demás', () => {
    const r = cleanCustomerRow(row({ Email: 'A@x.com, b@x.com' }))!
    expect(r.customer.email).toBe('a@x.com')
    expect(r.customer.notes).toContain('Otros correos: b@x.com')
  })

  it('RFC válido (incluido el genérico) se conserva; incompleto pasa a notas', () => {
    expect(cleanCustomerRow(row({ RFC: 'xaxx010101000' }))!.customer.rfc).toBe('XAXX010101000')
    const r = cleanCustomerRow(row({ RFC: 'LOGR890211' }))!
    expect(r.customer.rfc).toBeNull()
    expect(r.customer.notes).toContain('RFC original: LOGR890211')
  })

  it('conserva el término de pago distinto de pago inmediato y la lista de precios', () => {
    const r = cleanCustomerRow(row({ 'Término de pago': '15 días', 'Lista de precios - Nombre de la lista': 'MENUDEO' }))!
    expect(r.customer.notes).toBe('Término de pago: 15 días')
    expect(r.customer.priceListName).toBe('MENUDEO')
  })
})

describe('customerNameKey', () => {
  it('ignora mayúsculas, acentos y espacios repetidos', () => {
    expect(customerNameKey(' Horacio  Gómez ')).toBe('HORACIO GOMEZ')
  })
})

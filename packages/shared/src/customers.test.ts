import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { searchCustomersSchema, customerInputSchema, formatPhone, phoneSchema } from './customers.ts'

const base = { name: 'Juan Pérez', phone: '5512345678', email: '', rfc: '', address: '', notes: '' }

describe('customerInputSchema', () => {
  it('convierte los opcionales vacíos en null', () => {
    expect(customerInputSchema.parse({ ...base, address: '   ' })).toEqual({
      name: 'Juan Pérez',
      phone: '5512345678',
      email: null,
      rfc: null,
      address: null,
      notes: null,
    })
  })

  it('normaliza correo y RFC', () => {
    const c = customerInputSchema.parse({ ...base, email: ' Juan@Correo.MX ', rfc: 'pepj800101ab1' })
    expect(c.email).toBe('juan@correo.mx')
    expect(c.rfc).toBe('PEPJ800101AB1')
  })

  it('es idempotente: acepta su propia salida (lo que manda el front a la API)', () => {
    const output = customerInputSchema.parse({ ...base, phone: '(55) 1234-5678', rfc: 'pepj800101ab1' })
    expect(customerInputSchema.parse(output)).toEqual(output)
  })

  it('acepta RFC de persona moral (12 caracteres)', () => {
    expect(customerInputSchema.parse({ ...base, rfc: 'ABC010101XY9' }).rfc).toBe('ABC010101XY9')
  })

  it('rechaza datos inválidos con mensajes por campo', () => {
    const r = customerInputSchema.safeParse({ ...base, name: 'J', phone: '123', email: 'x@', rfc: 'NOPE' })
    expect(r.success).toBe(false)
    const fields = Object.keys(z.flattenError(r.error!).fieldErrors).sort()
    expect(fields).toEqual(['email', 'name', 'phone', 'rfc'])
  })
})

describe('phoneSchema', () => {
  it.each([
    ['55 1234 5678', '5512345678'],
    ['(55) 1234-5678', '5512345678'],
    ['55.1234.5678', '5512345678'],
    ['+52 55 1234 5678', '+525512345678'],
  ])('%s → %s', (input, expected) => {
    expect(phoneSchema.parse(input)).toBe(expected)
  })

  it('rechaza menos de 10 dígitos', () => {
    expect(phoneSchema.safeParse('1234 567').success).toBe(false)
  })
})

describe('searchCustomersSchema', () => {
  it('ignora una página inválida en lugar de fallar', () => {
    expect(searchCustomersSchema.parse({ q: ' juan ', page: 'abc' })).toEqual({ q: 'juan', page: undefined })
    expect(searchCustomersSchema.parse({ page: '3' })).toEqual({ page: 3 })
  })
})

describe('formatPhone', () => {
  it('agrupa números de 10 dígitos y deja los demás igual', () => {
    expect(formatPhone('5512345678')).toBe('55 1234 5678')
    expect(formatPhone('+525512345678')).toBe('+525512345678')
  })
})

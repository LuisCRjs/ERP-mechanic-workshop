import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { buscarClientesSchema, clienteInputSchema, formatearTelefono, telefonoSchema } from './clientes.ts'

const base = { nombre: 'Juan Pérez', telefono: '5512345678', email: '', rfc: '', direccion: '', notas: '' }

describe('clienteInputSchema', () => {
  it('convierte los opcionales vacíos en null', () => {
    expect(clienteInputSchema.parse({ ...base, direccion: '   ' })).toEqual({
      nombre: 'Juan Pérez',
      telefono: '5512345678',
      email: null,
      rfc: null,
      direccion: null,
      notas: null,
    })
  })

  it('normaliza correo y RFC', () => {
    const c = clienteInputSchema.parse({ ...base, email: ' Juan@Correo.MX ', rfc: 'pepj800101ab1' })
    expect(c.email).toBe('juan@correo.mx')
    expect(c.rfc).toBe('PEPJ800101AB1')
  })

  it('es idempotente: acepta su propia salida (lo que manda el front a la API)', () => {
    const salida = clienteInputSchema.parse({ ...base, telefono: '(55) 1234-5678', rfc: 'pepj800101ab1' })
    expect(clienteInputSchema.parse(salida)).toEqual(salida)
  })

  it('acepta RFC de persona moral (12 caracteres)', () => {
    expect(clienteInputSchema.parse({ ...base, rfc: 'ABC010101XY9' }).rfc).toBe('ABC010101XY9')
  })

  it('rechaza datos inválidos con mensajes por campo', () => {
    const r = clienteInputSchema.safeParse({ ...base, nombre: 'J', telefono: '123', email: 'x@', rfc: 'NOPE' })
    expect(r.success).toBe(false)
    const campos = Object.keys(z.flattenError(r.error!).fieldErrors).sort()
    expect(campos).toEqual(['email', 'nombre', 'rfc', 'telefono'])
  })
})

describe('telefonoSchema', () => {
  it.each([
    ['55 1234 5678', '5512345678'],
    ['(55) 1234-5678', '5512345678'],
    ['55.1234.5678', '5512345678'],
    ['+52 55 1234 5678', '+525512345678'],
  ])('%s → %s', (entrada, esperado) => {
    expect(telefonoSchema.parse(entrada)).toBe(esperado)
  })

  it('rechaza menos de 10 dígitos', () => {
    expect(telefonoSchema.safeParse('1234 567').success).toBe(false)
  })
})

describe('buscarClientesSchema', () => {
  it('ignora una página inválida en lugar de fallar', () => {
    expect(buscarClientesSchema.parse({ q: ' juan ', pagina: 'abc' })).toEqual({ q: 'juan', pagina: undefined })
    expect(buscarClientesSchema.parse({ pagina: '3' })).toEqual({ pagina: 3 })
  })
})

describe('formatearTelefono', () => {
  it('agrupa números de 10 dígitos y deja los demás igual', () => {
    expect(formatearTelefono('5512345678')).toBe('55 1234 5678')
    expect(formatearTelefono('+525512345678')).toBe('+525512345678')
  })
})

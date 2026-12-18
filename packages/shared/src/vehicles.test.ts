import { describe, expect, it } from 'vitest'
import { vehicleInputSchema, vehicleLabel } from './vehicles.ts'

const base = {
  customerId: '00000000-0000-4000-8000-000000000123',
  plates: '',
  vin: '',
  unitNumber: '',
  make: 'Nissan',
  model: 'Versa',
  year: '',
  color: '',
  engine: '',
  notes: '',
}

const errors = (data: object) => {
  const r = vehicleInputSchema.safeParse({ ...base, ...data })
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]))
}

describe('vehicleInputSchema', () => {
  it('solo marca, modelo y cliente son obligatorios; los vacíos quedan en null', () => {
    expect(vehicleInputSchema.parse(base)).toEqual({
      customerId: base.customerId,
      plates: null,
      vin: null,
      unitNumber: null,
      make: 'Nissan',
      model: 'Versa',
      year: null,
      color: null,
      engine: null,
      notes: null,
    })
    expect(errors({ make: ' ', model: '', customerId: '' })).toEqual({
      make: 'La marca es obligatoria',
      model: 'El modelo es obligatorio',
      customerId: 'Elige un cliente',
    })
  })

  it('normaliza placas y VIN a mayúsculas sin separadores', () => {
    const v = vehicleInputSchema.parse({ ...base, plates: ' abc-123-d ', vin: '3n1cn7ad5kl 812345' })
    expect(v.plates).toBe('ABC123D')
    expect(v.vin).toBe('3N1CN7AD5KL812345')
  })

  it('rechaza placas y VIN mal formados', () => {
    expect(errors({ plates: 'A1', vin: '3N1CN7AD5KL81234O' })).toEqual({
      plates: 'Placas inválidas',
      vin: 'VIN inválido (17 caracteres, sin I, O ni Q)',
    })
    expect(errors({ vin: '123' }).vin).toBeDefined()
  })

  it('valida el año', () => {
    expect(vehicleInputSchema.parse({ ...base, year: ' 2019 ' }).year).toBe(2019)
    expect(errors({ year: 'dos mil' }).year).toBe('Año inválido')
    expect(errors({ year: '1949' }).year).toBe('El año debe ser 1950 o posterior')
    expect(errors({ year: String(new Date().getFullYear() + 2) }).year).toBe('Año inválido')
    expect(errors({ year: String(new Date().getFullYear() + 1) })).toEqual({})
  })

  it('es idempotente: acepta su propia salida', () => {
    const out = vehicleInputSchema.parse({ ...base, plates: 'abc-123', year: '2019', color: 'Rojo' })
    expect(vehicleInputSchema.parse(out)).toEqual(out)
  })
})

describe('vehicleLabel', () => {
  it('omite el año si no hay', () => {
    expect(vehicleLabel({ make: 'Nissan', model: 'Versa', year: 2019 })).toBe('Nissan Versa 2019')
    expect(vehicleLabel({ make: 'Nissan', model: 'Versa', year: null })).toBe('Nissan Versa')
  })
})

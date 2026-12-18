import { describe, expect, it } from 'vitest'
import {
  createOrderSchema,
  formatOrderNumber,
  isOrderEditable,
  isQuoteEditable,
  parseOrderNumber,
  updateOrderSchema,
} from './orders.ts'

const vehicleId = '00000000-0000-4000-8000-000000000123'
const base = {
  vehicle: { mode: 'existing', id: vehicleId },
  mileage: '85,300',
  fuelLevel: 'half',
  reason: '',
  belongings: [],
  otherBelongings: '',
  damageNotes: '',
}

const errors = (data: object) => {
  const r = createOrderSchema.safeParse({ ...base, ...data })
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]))
}

describe('createOrderSchema', () => {
  it('normaliza el kilometraje y deja los vacíos en null (el motivo puede quedar vacío)', () => {
    expect(createOrderSchema.parse(base)).toEqual({
      vehicle: { mode: 'existing', id: vehicleId },
      mileage: 85300,
      fuelLevel: 'half',
      reason: null,
      belongings: [],
      otherBelongings: null,
      damageNotes: null,
    })
  })

  it('es idempotente: lo que valida el front lo vuelve a aceptar la API', () => {
    const once = createOrderSchema.parse({ ...base, reason: ' Ruido al frenar ', belongings: ['jack'] })
    expect(createOrderSchema.parse(once)).toEqual(once)
  })

  it('kilometraje obligatorio, entero y en rango', () => {
    expect(errors({ mileage: '' })).toEqual({ mileage: 'El kilometraje es obligatorio' })
    expect(errors({ mileage: 'mucho' })).toEqual({ mileage: 'Kilometraje inválido' })
    expect(errors({ mileage: '12.5' })).toEqual({ mileage: 'Kilometraje inválido' })
    expect(errors({ mileage: '-3' })).toEqual({ mileage: 'Kilometraje inválido' })
    expect(errors({ mileage: 2_000_001 })).toEqual({ mileage: 'Kilometraje inválido' })
    expect(errors({ mileage: 0 })).toEqual({})
  })

  it('vehículo obligatorio; gasolina opcional pero solo con niveles válidos', () => {
    expect(errors({ vehicle: { mode: 'existing', id: '' } })).toEqual({ vehicle: 'Elige un vehículo' })
    expect(createOrderSchema.parse({ ...base, fuelLevel: null }).fuelLevel).toBeNull()
    expect(errors({ fuelLevel: 'medio' })).toEqual({ fuelLevel: 'Nivel de gasolina inválido' })
  })

  it('acepta un vehículo nuevo con dueño registrado o nuevo, validando sus datos', () => {
    const newVehicle = (owner: object, extra: object = {}) => ({
      mode: 'new',
      data: { plates: 'abc-123', vin: '', unitNumber: '', make: 'Nissan', model: 'Versa', year: '', color: '', engine: '', notes: '', owner, ...extra },
    })
    const parsed = createOrderSchema.parse({ ...base, vehicle: newVehicle({ mode: 'existing', id: vehicleId }) })
    expect(parsed.vehicle).toMatchObject({ mode: 'new', data: { plates: 'ABC123', year: null, owner: { id: vehicleId } } })

    const customer = { name: 'Ana', phone: '55 1234 5678', email: '', rfc: '', address: '', notes: '' }
    expect(
      createOrderSchema.parse({ ...base, vehicle: newVehicle({ mode: 'new', data: customer }) }).vehicle,
    ).toMatchObject({ data: { owner: { mode: 'new', data: { name: 'Ana', phone: '5512345678', email: null } } } })

    const r = createOrderSchema.safeParse({
      ...base,
      vehicle: newVehicle({ mode: 'new', data: { ...customer, phone: '12' } }, { make: '' }),
    })
    expect(r.success ? [] : r.error.issues.map((i) => i.path.join('.'))).toEqual([
      'vehicle.data.make',
      'vehicle.data.owner.data.phone',
    ])
  })

  it('el checklist quita duplicados, respeta su orden y rechaza claves desconocidas', () => {
    expect(createOrderSchema.parse({ ...base, belongings: ['stereo', 'spare_tire', 'stereo'] }).belongings).toEqual([
      'spare_tire',
      'stereo',
    ])
    expect(errors({ belongings: ['sofa'] })).toHaveProperty('belongings')
  })

  it('la edición no acepta cambiar el vehículo', () => {
    const { vehicle: _, ...data } = base
    expect(updateOrderSchema.parse({ ...data, vehicle: 'otro' })).not.toHaveProperty('vehicle')
  })
})

describe('folio', () => {
  it('se muestra con prefijo y ceros', () => {
    expect(formatOrderNumber(123)).toBe('OS-000123')
    expect(formatOrderNumber(1234567)).toBe('OS-1234567')
  })

  it('se reconoce en búsquedas', () => {
    expect(parseOrderNumber('OS-000123')).toBe(123)
    expect(parseOrderNumber('os123')).toBe(123)
    expect(parseOrderNumber('#45')).toBe(45)
    expect(parseOrderNumber(' 7 ')).toBe(7)
    expect(parseOrderNumber('ABC123')).toBeNull()
    expect(parseOrderNumber('versa')).toBeNull()
  })
})

describe('isOrderEditable', () => {
  it('solo las órdenes cerradas dejan de editarse', () => {
    expect(isOrderEditable('reception')).toBe(true)
    expect(isOrderEditable('finished')).toBe(true)
    expect(isOrderEditable('delivered')).toBe(false)
    expect(isOrderEditable('cancelled')).toBe(false)
  })
})

describe('isQuoteEditable', () => {
  it('la cotización se bloquea al terminar (las piezas ya salieron) y en órdenes cerradas', () => {
    expect(isQuoteEditable('in_progress')).toBe(true)
    expect(isQuoteEditable('finished')).toBe(false)
    expect(isQuoteEditable('delivered')).toBe(false)
    expect(isQuoteEditable('cancelled')).toBe(false)
  })
})

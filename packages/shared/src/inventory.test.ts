import { describe, expect, it } from 'vitest'
import {
  createPartSchema,
  parseReceiptNumber,
  partNumberKey,
  partPriceInputSchema,
  receiptInputSchema,
  vehiclePartHint,
} from './inventory.ts'
import { costAmount, costSchema, formatQuantity, priceFromCost, removeVat, stockQuantitySchema } from './money.ts'
import { serviceInputSchema } from './services.ts'

const LIST = '11111111-1111-4111-8111-111111111111'

describe('decimales de inventario', () => {
  it('cantidad: hasta 3 decimales, mayor que cero', () => {
    expect(stockQuantitySchema().parse('4.5')).toBe('4.500')
    expect(stockQuantitySchema().safeParse('0').success).toBe(false)
    expect(stockQuantitySchema().safeParse('1.2345').success).toBe(false)
  })

  it('costo: hasta 4 decimales', () => {
    expect(costSchema().parse('$1,234.5')).toBe('1234.5000')
    expect(costSchema().parse('86.2069')).toBe('86.2069')
    expect(costSchema().safeParse('1.23456').success).toBe(false)
  })

  it('precio = costo × (1 + margen), redondeado al centavo', () => {
    expect(priceFromCost('45.0000', '60.00')).toBe('72.00')
    expect(priceFromCost('70.0000', '35.00')).toBe('94.50')
    expect(priceFromCost('86.2069', '40.00')).toBe('120.69')
    expect(priceFromCost('0.0000', '40.00')).toBe('0.00')
  })

  it('importe e IVA', () => {
    expect(costAmount('3.000', '33.3333')).toBe('100.00')
    expect(removeVat('116', 16)).toBe('100.0000')
    expect(removeVat('99.99', 16)).toBe('86.1983')
  })

  it('formato de cantidad con 3 decimales', () => {
    expect(formatQuantity('4.500')).toBe('4.5')
    expect(formatQuantity('2.00')).toBe('2')
  })
})

describe('refacciones', () => {
  const base = {
    code: '',
    name: ' Filtro de aceite ',
    brandId: null,
    partNumber: 'GP-153',
    barcode: null,
    origin: 'aftermarket',
    categoryId: null,
    unit: 'piece',
    shelfLocation: '',
    minStock: '',
    satProductKey: '',
    satUnitKey: 'h87',
    lastCost: '45',
    notes: null,
    references: [{ kind: 'oe', brandName: 'Nissan', number: '15208-65F0E' }],
    prices: [{ priceListId: LIST, marginPercent: '60', price: null }],
    initialStock: '',
  }

  it('normaliza y deja vacíos como null', () => {
    const p = createPartSchema.parse(base)
    expect(p).toMatchObject({ code: null, name: 'Filtro de aceite', minStock: null, initialStock: null, satUnitKey: 'H87' })
    expect(p.lastCost).toBe('45.0000')
    expect(createPartSchema.parse(p)).toEqual(p)
  })

  it('precio: margen o precio fijo', () => {
    const r = partPriceInputSchema.safeParse({ priceListId: LIST, marginPercent: null, price: null })
    expect(r.error?.issues[0]?.message).toBe('Escribe el margen o un precio fijo')
  })

  it('clave SAT de 8 dígitos', () => {
    expect(createPartSchema.safeParse({ ...base, satProductKey: '123' }).success).toBe(false)
  })

  it('llave de número de parte', () => {
    expect(partNumberKey('gp-153')).toBe('GP153')
    expect(partNumberKey('15208 65F0E')).toBe('1520865F0E')
  })
})

describe('entradas', () => {
  it('exige al menos un renglón y fecha válida', () => {
    const r = receiptInputSchema.safeParse({ supplierName: null, supplierInvoice: null, receivedOn: '2026-13-01', notes: null, lines: [] })
    expect(r.error?.issues.map((i) => i.path.join('.'))).toEqual(['receivedOn', 'lines'])
  })

  it('folio', () => {
    expect(parseReceiptNumber('EN-000045')).toBe(45)
    expect(parseReceiptNumber('en45')).toBe(45)
    expect(parseReceiptNumber('pistón')).toBeNull()
  })
})

describe('servicios', () => {
  const base = {
    code: null,
    name: 'Alineación',
    categoryId: null,
    laborMode: 'fixed',
    price: '450',
    hours: '2',
    satProductKey: null,
    satUnitKey: 'E48',
    notes: null,
  }

  it('precio fijo descarta horas; por horas descarta precio', () => {
    expect(serviceInputSchema.parse(base)).toMatchObject({ price: '450.00', hours: null })
    expect(serviceInputSchema.parse({ ...base, laborMode: 'hourly' })).toMatchObject({ price: null, hours: '2.00' })
  })

  it('precio fijo sin precio es inválido', () => {
    const r = serviceInputSchema.safeParse({ ...base, price: null })
    expect(r.error?.issues[0]?.path).toEqual(['price'])
  })
})

describe('vehiclePartHint', () => {
  it('nota de la aplicación, uso en el modelo o equivalente', () => {
    expect(vehiclePartHint({ fit: 'application', note: 'Motor 1.6', usage: null })).toBe('Motor 1.6')
    expect(vehiclePartHint({ fit: 'application', note: 'Motor 1.6', usage: { times: 2, years: [2010, 2011, 2012] } })).toBe(
      'Motor 1.6 · usada 2 veces (2010–2012)',
    )
    expect(vehiclePartHint({ fit: 'used', note: null, usage: { times: 1, years: [2012] } })).toBe('usada 1 vez (2012)')
    expect(vehiclePartHint({ fit: 'used', note: null, usage: { times: 3, years: [2008, 2010, 2012] } })).toBe(
      'usada 3 veces (2008, 2010 y 2012)',
    )
    expect(vehiclePartHint({ fit: 'equivalent', note: null, usage: null })).toBe('equivalente')
  })
})

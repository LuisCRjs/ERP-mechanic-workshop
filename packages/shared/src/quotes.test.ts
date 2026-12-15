import { describe, expect, it } from 'vitest'
import { formatMoney, formatQuantity, fromHundredths, moneySchema, percentSchema, toHundredths } from './money.ts'
import { computeTotals, itemAmounts, orderDiscountSchema, orderItemInputSchema } from './quotes.ts'

const item = (quantity: string, unitPrice: string, discountPercent = '0.00') => ({ quantity, unitPrice, discountPercent })

describe('dinero', () => {
  it('convierte entre texto decimal y centésimas sin pasar por float', () => {
    expect(toHundredths('1234.5')).toBe(123450)
    expect(toHundredths('0.07')).toBe(7)
    expect(fromHundredths(123450)).toBe('1234.50')
    expect(fromHundredths(5)).toBe('0.05')
    expect(() => toHundredths('1.234')).toThrow()
  })

  it('normaliza importes de formulario y es idempotente', () => {
    expect(moneySchema().parse('$1,234.5')).toBe('1234.50')
    expect(moneySchema().parse(450)).toBe('450.00')
    expect(moneySchema().parse('450.00')).toBe('450.00')
    expect(moneySchema().safeParse('12.345').success).toBe(false)
    expect(moneySchema().safeParse('-5').success).toBe(false)
    expect(moneySchema('Escribe el precio').safeParse('').error?.issues[0]?.message).toBe('Escribe el precio')
  })

  it('porcentaje vacío cuenta como 0 y no pasa de 100', () => {
    expect(percentSchema.parse('')).toBe('0.00')
    expect(percentSchema.parse('12.5')).toBe('12.50')
    expect(percentSchema.safeParse('101').success).toBe(false)
  })

  it('formatea para pantalla', () => {
    expect(formatMoney('1234.50')).toBe('$1,234.50')
    expect(formatQuantity('2.00')).toBe('2')
    expect(formatQuantity('1.50')).toBe('1.5')
  })
})

describe('orderItemInputSchema', () => {
  const PART_ID = '11111111-1111-4111-8111-111111111111'
  const base = { kind: 'part', laborMode: null, partId: PART_ID, description: ' Balatas ', quantity: '2', unitPrice: '350', discountPercent: '' }

  it('refacción: normaliza y no lleva modo de mano de obra', () => {
    expect(orderItemInputSchema.parse({ ...base, laborMode: 'hourly', serviceId: PART_ID })).toEqual({
      kind: 'part',
      laborMode: null,
      partId: PART_ID,
      serviceId: null,
      description: 'Balatas',
      quantity: '2.00',
      unitPrice: '350.00',
      discountPercent: '0.00',
    })
  })

  it('refacción exige elegirla del catálogo', () => {
    const r = orderItemInputSchema.safeParse({ ...base, partId: null })
    expect(r.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
      ['partId', 'Elige la refacción del catálogo'],
    ])
  })

  it('mano de obra no lleva refacción', () => {
    expect(orderItemInputSchema.parse({ ...base, kind: 'labor', laborMode: 'fixed' }).partId).toBeNull()
  })

  it('mano de obra exige precio fijo o por horas', () => {
    const r = orderItemInputSchema.safeParse({ ...base, kind: 'labor' })
    expect(r.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
      ['laborMode', 'Elige precio fijo o por horas'],
    ])
    expect(orderItemInputSchema.parse({ ...base, kind: 'labor', laborMode: 'hourly', quantity: '1.5' }).quantity).toBe('1.50')
  })

  it('cantidad mayor a cero y descripción obligatoria', () => {
    const r = orderItemInputSchema.safeParse({ ...base, quantity: '0', description: '' })
    expect(Object.fromEntries(r.error!.issues.map((i) => [i.path[0], i.message]))).toEqual({
      quantity: 'Cantidad inválida',
      description: 'Escribe la descripción',
    })
  })
})

describe('totales', () => {
  it('importe y descuento por partida redondeados al centavo', () => {
    expect(itemAmounts(item('1.50', '333.33'))).toEqual({ amount: '500.00', netAmount: '500.00' })
    expect(itemAmounts(item('3.00', '99.99', '10.00'))).toEqual({ amount: '299.97', netAmount: '269.97' })
  })

  it('subtotal, descuentos, IVA 16% y total', () => {
    const items = [item('2.00', '350.00', '10.00'), item('1.00', '450.00')]
    // 700 − 70 + 450 = 1080; 10% global = 108; base 972; IVA 155.52
    expect(computeTotals(items, { type: 'percent', value: '10.00' })).toEqual({
      subtotal: '1150.00',
      itemDiscounts: '70.00',
      orderDiscount: '108.00',
      taxableAmount: '972.00',
      tax: '155.52',
      total: '1127.52',
    })
  })

  it('descuento en monto no pasa de la base; sin partidas todo es cero', () => {
    expect(computeTotals([item('1.00', '100.00')], { type: 'amount', value: '500.00' })).toMatchObject({
      orderDiscount: '100.00',
      total: '0.00',
    })
    expect(computeTotals([], { type: 'none' }).total).toBe('0.00')
  })

  it('el descuento global se valida según su tipo', () => {
    expect(orderDiscountSchema.parse({ type: 'amount', value: '$1,000' })).toEqual({ type: 'amount', value: '1000.00' })
    expect(orderDiscountSchema.safeParse({ type: 'percent', value: '150' }).success).toBe(false)
    expect(orderDiscountSchema.parse({ type: 'none', value: 'x' })).toEqual({ type: 'none' })
  })
})

import { describe, expect, it } from 'vitest'
import { customerInputSchema } from './customers.ts'
import { invoiceAmounts, invoiceBlocker, invoiceReceiverSchema, suggestedPaymentForm } from './invoices.ts'
import { fromHundredths, toHundredths } from './money.ts'
import { computeTotals, type OrderDiscountInput } from './quotes.ts'
import { regimesFor, usesFor } from './tax.ts'

const item = (quantity: string, unitPrice: string, discountPercent = '0.00') => ({ quantity, unitPrice, discountPercent })
const amounts = (items: ReturnType<typeof item>[], discount: OrderDiscountInput) =>
  invoiceAmounts(items, discount, computeTotals(items, discount).orderDiscount)

describe('invoiceAmounts', () => {
  it('sin descuento general deja el de cada renglón', () => {
    expect(amounts([item('2.00', '100.00', '10.00'), item('1.00', '50.00')], { type: 'none' })).toEqual([
      { amount: '200.00', discount: '20.00' },
      { amount: '50.00', discount: '0.00' },
    ])
  })

  it('reparte el descuento general sin perder centavos', () => {
    const items = [item('1.00', '33.33'), item('1.00', '33.33'), item('1.00', '33.34'), item('3.00', '7.77', '5.00')]
    for (const discount of [{ type: 'amount', value: '10.00' }, { type: 'percent', value: '7.50' }] as OrderDiscountInput[]) {
      const net = amounts(items, discount).reduce((s, a) => s + toHundredths(a!.amount) - toHundredths(a!.discount), 0)
      expect(fromHundredths(net)).toBe(computeTotals(items, discount).taxableAmount)
    }
  })

  it('no factura lo que quedó en cero', () => {
    expect(amounts([item('1.00', '0.00'), item('1.00', '80.00', '100.00'), item('1.00', '80.00')], { type: 'none' })).toEqual([null, null, { amount: '80.00', discount: '0.00' }])
    expect(amounts([item('1.00', '80.00')], { type: 'percent', value: '100.00' })).toEqual([null])
  })
})

it('propone la forma con la que más se pagó; con tarjeta hay que elegir', () => {
  const p = (method: 'cash' | 'card' | 'transfer', amount: string, extra = {}) => ({ kind: 'payment' as const, method, amount, cancelled: false, ...extra })
  expect(suggestedPaymentForm([])).toBeNull()
  expect(suggestedPaymentForm([p('cash', '100.00'), p('transfer', '500.00')])).toBe('03')
  expect(suggestedPaymentForm([p('cash', '100.00'), p('transfer', '500.00', { cancelled: true })])).toBe('01')
  expect(suggestedPaymentForm([p('card', '100.00')])).toBeNull()
})

describe('datos fiscales', () => {
  it('el régimen depende del RFC y el uso del régimen', () => {
    expect(regimesFor('URE180429TM6')).toContain('601')
    expect(regimesFor('URE180429TM6')).not.toContain('612')
    expect(regimesFor('CACX7605101P8')).toEqual(expect.arrayContaining(['612', '626']))
    expect(usesFor('616')).toEqual(['S01'])
  })

  it('escribe el nombre como lo tiene el SAT', () => {
    const r = { rfc: 'ure180429tm6', legalName: ' Empresa  Ejemplo ', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' }
    expect(invoiceReceiverSchema.parse(r)).toMatchObject({ rfc: 'URE180429TM6', legalName: 'EMPRESA EJEMPLO' })
    expect(invoiceReceiverSchema.safeParse({ ...r, taxRegime: '605' }).success).toBe(false)
  })

  it('en el cliente son opcionales: vacíos se guardan vacíos y si no vienen no cambian', () => {
    const c = { name: 'Ana', phone: '5512341234', email: '', rfc: '', address: '', notes: '' }
    expect(customerInputSchema.parse(c)).not.toHaveProperty('taxRegime')
    expect(customerInputSchema.parse({ ...c, legalName: '', taxRegime: '', postalCode: '', cfdiUse: '' })).toMatchObject({ legalName: null, taxRegime: null, postalCode: null, cfdiUse: null })
  })
})

it('dice por qué no se puede facturar', () => {
  const order = { status: 'finished', total: '100.00', invoice: null }
  expect(invoiceBlocker(order)).toBeNull()
  expect(invoiceBlocker({ ...order, status: 'approved' })).toMatch(/terminada/)
  expect(invoiceBlocker({ ...order, total: '0.00' })).toMatch(/nada que facturar/)
  expect(invoiceBlocker({ ...order, invoice: { id: 'x', number: 3, status: 'valid' } })).toBe('Ya tiene la factura FAC-000003')
})

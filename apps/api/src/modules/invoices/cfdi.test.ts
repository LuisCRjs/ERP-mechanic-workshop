import { describe, expect, it } from 'vitest'
import { fakeCfdi } from '../../../test/fake-invoicing.ts'
import { readCfdi, stampString, verificationUrl } from './cfdi.ts'

const xml = fakeCfdi(
  {
    externalId: 'x',
    series: 'FAC',
    folio: 7,
    receiver: { rfc: 'P&G951212AB1', legalName: 'TORNOS "EL ÑERO" & CIA', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' },
    paymentMethod: 'PUE',
    paymentForm: '03',
    lines: [{ description: 'Balero 5/8" > 2', quantity: '2.00', unitPrice: '100.00', discount: '20.00', satProductKey: '31171500', satUnitKey: 'H87', unitName: 'Pieza' }],
  },
  'AAAAAAAA-1111-4222-8333-000000000001',
)

describe('readCfdi', () => {
  it('lee importes, partes y timbre, con sus caracteres especiales', () => {
    const c = readCfdi(xml)
    expect(c).toMatchObject({ subtotal: '200.00', discount: '20.00', tax: '28.80', total: '208.80', paymentMethod: 'PUE' })
    expect(c.receiver).toMatchObject({ rfc: 'P&G951212AB1', name: 'TORNOS "EL ÑERO" & CIA' })
    expect(c.lines).toEqual([{ productKey: '31171500', unit: 'Pieza', description: 'Balero 5/8" > 2', quantity: '2.00', unitPrice: '100.00', amount: '200.00', discount: '20.00', tax: '28.80' }])
  })

  it('arma la cadena original y el QR del SAT', () => {
    const c = readCfdi(xml)
    expect(stampString(c)).toBe(`||1.1|${c.stamp.uuid}|2026-12-29T13:19:16|SPR190613I52|${c.issuerSeal}|30001000000500003456||`)
    const url = new URL(verificationUrl(c))
    expect(Object.fromEntries(url.searchParams)).toEqual({ id: c.stamp.uuid, re: 'EKU9003173C9', rr: 'P&G951212AB1', tt: '208.80', fe: c.issuerSeal.slice(-8) })
  })

  it('rechaza lo que no está timbrado', () => {
    expect(() => readCfdi('<html></html>')).toThrow('no es un CFDI')
  })
})

import { describe, expect, it } from 'vitest'
import { createFacturapiClient } from './facturapi.ts'
import type { ProviderDraft } from './provider.ts'

const DRAFT: ProviderDraft = {
  externalId: 'ext-1',
  series: 'FAC',
  folio: 12,
  receiver: { rfc: 'URE180429TM6', legalName: 'EMPRESA EJEMPLO', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' },
  paymentMethod: 'PUE',
  paymentForm: '03',
  lines: [{ description: 'Filtro', quantity: '2.00', unitPrice: '107.76', discount: '10.50', satProductKey: '40161513', satUnitKey: 'H87', unitName: 'Pieza' }],
}

function client(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = []
  const api = createFacturapiClient({
    apiKey: 'sk_test_x',
    fetch: async (url, init) => {
      calls.push({ url: String(url), init: init! })
      return answer()
    },
  })
  return { api, calls }
}
const ok = (extra: object = {}) => Response.json({ id: 'i1', status: 'draft', cancellation_status: 'none', total: 237.82, uuid: null, livemode: false, ...extra })

describe('Facturapi', () => {
  it('manda el borrador con precios sin IVA y el descuento del renglón', async () => {
    const { api, calls } = client(() => ok())
    expect(await api.createDraft(DRAFT)).toEqual({ id: 'i1', status: 'draft', cancelRequested: false, total: '237.82', uuid: null, test: true })
    expect(calls[0]!.url).toBe('https://www.facturapi.io/v2/invoices')
    expect(calls[0]!.init.headers).toMatchObject({ authorization: 'Bearer sk_test_x' })
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({
      type: 'I',
      status: 'draft',
      external_id: 'ext-1',
      series: 'FAC',
      folio_number: 12,
      customer: { legal_name: 'EMPRESA EJEMPLO', tax_id: 'URE180429TM6', tax_system: '601', address: { zip: '04310' } },
      use: 'G03',
      payment_method: 'PUE',
      payment_form: '03',
      items: [{ quantity: 2, discount: 10.5, product: { product_key: '40161513', unit_key: 'H87', price: 107.76, tax_included: false, taxes: [{ type: 'IVA', rate: 0.16 }] } }],
    })
  })

  it('sube el certificado con la clave real y lee cuál quedó', async () => {
    const organization = { id: 'o1', legal: { tax_id: 'EKU9003173C9' }, certificate: { has_certificate: true, expires_at: '2027-05-18T00:00:00.000Z', serial_number: '30001000000500003416' } }
    const { api, calls } = client(() => Response.json(organization))
    const csd = { rfc: 'EKU9003173C9', serialNumber: '30001000000500003416', expiresAt: new Date('2027-05-18T00:00:00Z') }
    expect(await api.uploadCertificate({ cer: Buffer.from('cer'), key: Buffer.from('key'), password: 'secreta' })).toEqual(csd)
    const { url, init } = calls[0]!
    expect([init.method, url]).toEqual(['PUT', 'https://www.facturapi.io/v2/organizations/me/certificate'])
    // `fetch` pone el tipo con su separador; ponerlo a mano lo rompe.
    expect(init.headers).not.toHaveProperty('content-type')
    const form = init.body as FormData
    expect([await (form.get('cer') as File).text(), await (form.get('key') as File).text(), form.get('password')]).toEqual(['cer', 'key', 'secreta'])

    expect(api.live).toBe(false)
    expect(createFacturapiClient({ apiKey: 'sk_live_x' }).live).toBe(true)
    expect(await client(() => Response.json({ id: 'o1', certificate: { has_certificate: false } })).api.certificate()).toBeNull()
  })

  it('pide el saldo de la factura y manda con él el complemento de pago', async () => {
    const summary = client(() =>
      Response.json({ uuid: 'U-1', folio_number: 12, series: 'FAC', installment: 2, last_balance: 6600, total: 11600, currency: 'MXN', amount: 1000.5, taxes: [{ base: 862.5, rate: 0.16, type: 'IVA', factor: 'Tasa', withholding: false }] }),
    )
    const paid = await summary.api.paymentSummary('i1', '1000.50')
    expect(summary.calls[0]!.url).toBe('https://www.facturapi.io/v2/invoices/i1/payment-summary?amount=1000.5')
    expect(paid).toMatchObject({ uuid: 'U-1', installment: 2, previousBalance: '6600.00', amount: '1000.50' })

    const { api, calls } = client(() => ok({ total: 0 }))
    await api.createPaymentDraft({ externalId: 'ext-2', series: 'CP', folio: 3, receiver: DRAFT.receiver, paymentForm: '03', paidAt: new Date('2026-12-28T18:00:00Z'), invoice: { ...paid, series: 'FAC', folio: 12 } })
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      type: 'P',
      status: 'draft',
      external_id: 'ext-2',
      series: 'CP',
      folio_number: 3,
      customer: { legal_name: 'EMPRESA EJEMPLO', tax_id: 'URE180429TM6', tax_system: '601', address: { zip: '04310' } },
      complements: [
        {
          type: 'pago',
          data: [
            {
              payment_form: '03',
              date: '2026-12-28T18:00:00.000Z',
              related_documents: [
                { uuid: 'U-1', series: 'FAC', folio_number: 12, installment: 2, last_balance: 6600, amount: 1000.5, taxes: [{ base: 862.5, rate: 0.16, type: 'IVA', factor: 'Tasa', withholding: false }] },
              ],
            },
          ],
        },
      ],
    })
  })

  it('distingue lo que rechazó de lo que no se sabe si se hizo', async () => {
    const answers: [() => Response, string][] = [
      [() => Response.json({ message: 'RFC inválido', code: 'invalid_request' }, { status: 400 }), 'rejected'],
      [() => Response.json({ message: 'En curso' }, { status: 409 }), 'unknown'],
      [() => new Response('<html>', { status: 502 }), 'unknown'],
      [() => Response.json({ otra: 'cosa' }), 'unknown'],
      [
        () => {
          throw new TypeError('fetch failed')
        },
        'unknown',
      ],
    ]
    for (const [answer, kind] of answers) await expect(client(answer).api.stamp('i1')).rejects.toMatchObject({ name: 'ProviderError', kind })
    await expect(client(answers[0]![0]).api.stamp('i1')).rejects.toThrow('RFC inválido')
  })

  it('cancela con motivo y avisa si falta que acepte el cliente', async () => {
    const { api, calls } = client(() => ok({ status: 'valid', cancellation_status: 'pending', uuid: 'u' }))
    expect(await api.cancel('i1', '02')).toMatchObject({ status: 'valid', cancelRequested: true })
    expect(calls[0]).toMatchObject({ url: 'https://www.facturapi.io/v2/invoices/i1?motive=02', init: { method: 'DELETE' } })
  })
})

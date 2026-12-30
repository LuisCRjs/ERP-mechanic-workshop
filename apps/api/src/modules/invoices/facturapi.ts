import { type Csd, fromHundredths, IVA_RATE_PERCENT, satProductSchema } from '@erp/shared'
import { z } from 'zod'
import { type InvoicingProvider, type PaidInvoice, type ProviderDraft, ProviderError, type ProviderInvoice } from './provider.ts'

/*
 * Facturapi (API v2, https://docs.facturapi.io/api). Se usa su API directa: son
 * pocas llamadas y no hace falta su SDK. La clave decide si es de prueba o real.
 */

const BASE_URL = 'https://www.facturapi.io/v2'
/** Timbrar pasa por el SAT: puede tardar bastante más que una consulta. */
const TIMEOUT_MS = 45_000

const invoiceSchema = z.object({
  id: z.string(),
  status: z.enum(['draft', 'pending', 'valid', 'canceled', 'failed']),
  cancellation_status: z.string().nullish(),
  total: z.number().nullish(),
  uuid: z.string().nullish(),
  livemode: z.boolean(),
})
const paymentSummarySchema = z.object({
  uuid: z.string(),
  installment: z.number().int(),
  last_balance: z.number(),
  amount: z.number(),
  taxes: z.object({ type: z.string(), factor: z.string(), rate: z.number(), base: z.number(), withholding: z.boolean() }).array(),
})
const errorSchema = z.object({ message: z.string(), code: z.string().nullish() })
/** Lo que se usa de la organización: su certificado y el RFC que se lee de él. */
const organizationSchema = z.object({
  legal: z.object({ tax_id: z.string().nullish() }).nullish(),
  certificate: z.object({ has_certificate: z.boolean().nullish(), expires_at: z.coerce.date().nullish(), serial_number: z.string().nullish() }).nullish(),
})
const catalogSchema = z.object({ data: satProductSchema.array() })

const money = (n: number) => fromHundredths(Math.round(n * 100))
const toPaidInvoice = (body: unknown): PaidInvoice => {
  const s = paymentSummarySchema.parse(body)
  return { uuid: s.uuid, installment: s.installment, previousBalance: money(s.last_balance), amount: money(s.amount), taxes: s.taxes }
}
const toCustomer = (r: ProviderDraft['receiver']) => ({
  legal_name: r.legalName,
  tax_id: r.rfc,
  tax_system: r.taxRegime,
  address: { zip: r.postalCode },
})

const toCsd = (body: unknown): Csd | null => {
  const { legal, certificate: c } = organizationSchema.parse(body)
  return c?.has_certificate ? { rfc: legal?.tax_id ?? null, serialNumber: c.serial_number ?? null, expiresAt: c.expires_at ?? null } : null
}

const toInvoice = (body: unknown): ProviderInvoice => {
  const i = invoiceSchema.parse(body)
  return {
    id: i.id,
    status: i.status,
    cancelRequested: i.cancellation_status === 'pending',
    total: money(i.total ?? 0),
    uuid: i.uuid ?? null,
    test: !i.livemode,
  }
}

export function createFacturapiClient({
  apiKey,
  baseUrl = BASE_URL,
  fetch: doFetch = fetch,
}: {
  apiKey: string
  baseUrl?: string
  fetch?: typeof fetch
}): InvoicingProvider {
  async function call(method: string, path: string, body?: unknown): Promise<Response> {
    let res: Response
    try {
      res = await doFetch(`${baseUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${apiKey}`, ...(body === undefined || body instanceof FormData ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (err) {
      throw new ProviderError('unknown', 'Facturapi no contestó', { cause: err })
    }
    if (res.ok) return res
    const parsed = errorSchema.safeParse(await res.json().catch(() => null))
    const message = parsed.success ? parsed.data.message : `Facturapi contestó ${res.status}`
    if (res.status === 401) throw new ProviderError('rejected', 'La clave de Facturapi no es válida: revisa FACTURAPI_KEY')
    // 409: la misma operación está en curso o ya se hizo. 5xx: no se sabe si alcanzó a hacerse.
    throw new ProviderError(res.status === 409 || res.status >= 500 ? 'unknown' : 'rejected', message)
  }

  /** Una respuesta con otra forma no dice si la operación se hizo. */
  async function json<T>(res: Response, parse: (body: unknown) => T): Promise<T> {
    try {
      return parse(await res.json())
    } catch (err) {
      throw new ProviderError('unknown', 'Facturapi contestó algo que no se entendió', { cause: err })
    }
  }
  const invoice = async (method: string, path: string, body?: unknown) => json(await call(method, path, body), toInvoice)
  const at = (id: string, rest = '') => `/invoices/${encodeURIComponent(id)}${rest}`

  return {
    createDraft: (d) =>
      invoice('POST', '/invoices', {
        type: 'I',
        status: 'draft',
        external_id: d.externalId,
        series: d.series,
        folio_number: d.folio,
        customer: toCustomer(d.receiver),
        use: d.receiver.cfdiUse,
        payment_method: d.paymentMethod,
        payment_form: d.paymentForm,
        items: d.lines.map((l) => ({
          quantity: Number(l.quantity),
          discount: Number(l.discount),
          product: {
            description: l.description,
            product_key: l.satProductKey,
            unit_key: l.satUnitKey,
            unit_name: l.unitName,
            price: Number(l.unitPrice),
            tax_included: false,
            taxes: [{ type: 'IVA', rate: IVA_RATE_PERCENT / 100 }],
          },
        })),
      }),
    paymentSummary: async (id, amount) => json(await call('GET', at(id, `/payment-summary?amount=${Number(amount)}`)), toPaidInvoice),
    createPaymentDraft: ({ invoice: paid, ...d }) =>
      invoice('POST', '/invoices', {
        type: 'P',
        status: 'draft',
        external_id: d.externalId,
        series: d.series,
        folio_number: d.folio,
        customer: toCustomer(d.receiver),
        complements: [
          {
            type: 'pago',
            data: [
              {
                payment_form: d.paymentForm,
                date: d.paidAt.toISOString(),
                related_documents: [
                  {
                    uuid: paid.uuid,
                    series: paid.series,
                    folio_number: paid.folio,
                    installment: paid.installment,
                    last_balance: Number(paid.previousBalance),
                    amount: Number(paid.amount),
                    taxes: paid.taxes,
                  },
                ],
              },
            ],
          },
        ],
      }),
    async deleteDraft(id) {
      await call('DELETE', at(id))
    },
    stamp: (id) => invoice('POST', at(id, '/stamp')),
    get: (id) => invoice('GET', at(id)),
    refresh: (id) => invoice('PUT', at(id, '/status')),
    cancel: (id, motive) => invoice('DELETE', at(id, `?motive=${motive}`)),
    xml: async (id) => (await call('GET', at(id, '/xml'))).text(),
    live: apiKey.startsWith('sk_live_'),
    certificate: async () => json(await call('GET', '/organizations/me'), toCsd),
    async uploadCertificate({ cer, key, password }) {
      const form = new FormData()
      form.set('cer', new Blob([new Uint8Array(cer)]), 'csd.cer')
      form.set('key', new Blob([new Uint8Array(key)]), 'csd.key')
      form.set('password', password)
      return json(await call('PUT', '/organizations/me/certificate', form), toCsd)
    },
    searchProducts: async (q) =>
      json(await call('GET', `/catalogs/products?q=${encodeURIComponent(q)}`), (b) =>
        catalogSchema.parse(b).data.map(({ key, description }) => ({ key, description })),
      ),
  }
}

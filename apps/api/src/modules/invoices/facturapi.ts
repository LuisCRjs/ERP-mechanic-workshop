import { fromHundredths, IVA_RATE_PERCENT, satProductSchema } from '@erp/shared'
import { z } from 'zod'
import { type InvoicingProvider, ProviderError, type ProviderInvoice } from './provider.ts'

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
const errorSchema = z.object({ message: z.string(), code: z.string().nullish() })
const catalogSchema = z.object({ data: satProductSchema.array() })

const toInvoice = (body: unknown): ProviderInvoice => {
  const i = invoiceSchema.parse(body)
  return {
    id: i.id,
    status: i.status,
    cancelRequested: i.cancellation_status === 'pending',
    total: fromHundredths(Math.round((i.total ?? 0) * 100)),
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
        headers: { authorization: `Bearer ${apiKey}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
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
        customer: {
          legal_name: d.receiver.legalName,
          tax_id: d.receiver.rfc,
          tax_system: d.receiver.taxRegime,
          address: { zip: d.receiver.postalCode },
        },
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
    async deleteDraft(id) {
      await call('DELETE', at(id))
    },
    stamp: (id) => invoice('POST', at(id, '/stamp')),
    get: (id) => invoice('GET', at(id)),
    refresh: (id) => invoice('PUT', at(id, '/status')),
    cancel: (id, motive) => invoice('DELETE', at(id, `?motive=${motive}`)),
    xml: async (id) => (await call('GET', at(id, '/xml'))).text(),
    searchProducts: async (q) =>
      json(await call('GET', `/catalogs/products?q=${encodeURIComponent(q)}`), (b) =>
        catalogSchema.parse(b).data.map(({ key, description }) => ({ key, description })),
      ),
  }
}

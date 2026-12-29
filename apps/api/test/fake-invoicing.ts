import { type CancelMotive, fromHundredths, toHundredths } from '@erp/shared'
import { type InvoicingProvider, type ProviderDraft, ProviderError, type ProviderInvoice } from '../src/modules/invoices/provider.ts'

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const SEAL = 'SELLOdePRUEBAsinVALIDEZabcdefghijklmnopqrstuvwxyz0123456'.repeat(6)

/** Importes como los calcula el SAT: IVA redondeado por renglón. */
function amounts(d: ProviderDraft) {
  const lines = d.lines.map((l) => {
    const amount = Math.round((toHundredths(l.quantity) * toHundredths(l.unitPrice)) / 100)
    const discount = toHundredths(l.discount)
    return { ...l, amount, discountCents: discount, tax: Math.round((amount - discount) * 0.16) }
  })
  const sum = (f: (l: (typeof lines)[number]) => number) => lines.reduce((s, l) => s + f(l), 0)
  const subtotal = sum((l) => l.amount)
  const discount = sum((l) => l.discountCents)
  const tax = sum((l) => l.tax)
  return { lines, subtotal, discount, tax, total: subtotal - discount + tax }
}

export function fakeCfdi(d: ProviderDraft, uuid: string): string {
  const a = amounts(d)
  const r = d.receiver
  return `<?xml version="1.0" encoding="utf-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="${d.series}" Folio="${d.folio}" Fecha="2026-12-29T13:19:00" Sello="${SEAL}" FormaPago="${d.paymentForm}" NoCertificado="30001000000500003416" SubTotal="${fromHundredths(a.subtotal)}" Descuento="${fromHundredths(a.discount)}" Moneda="MXN" Total="${fromHundredths(a.total)}" TipoDeComprobante="I" Exportacion="01" MetodoPago="${d.paymentMethod}" LugarExpedicion="29000">
<cfdi:Emisor Rfc="EKU9003173C9" Nombre="ESCUELA KEMPER URGATE" RegimenFiscal="601"/>
<cfdi:Receptor Rfc="${escape(r.rfc)}" Nombre="${escape(r.legalName)}" DomicilioFiscalReceptor="${r.postalCode}" RegimenFiscalReceptor="${r.taxRegime}" UsoCFDI="${r.cfdiUse}"/>
<cfdi:Conceptos>${a.lines
    .map(
      (l) =>
        `<cfdi:Concepto ClaveProdServ="${l.satProductKey}" Cantidad="${l.quantity}" ClaveUnidad="${l.satUnitKey}" Unidad="${l.unitName}" Descripcion="${escape(l.description)}" ValorUnitario="${l.unitPrice}" Importe="${fromHundredths(l.amount)}" Descuento="${l.discount}" ObjetoImp="02"><cfdi:Impuestos><cfdi:Traslados><cfdi:Traslado Base="${fromHundredths(l.amount - l.discountCents)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${fromHundredths(l.tax)}"/></cfdi:Traslados></cfdi:Impuestos></cfdi:Concepto>`,
    )
    .join('')}</cfdi:Conceptos>
<cfdi:Impuestos TotalImpuestosTrasladados="${fromHundredths(a.tax)}"><cfdi:Traslados><cfdi:Traslado Base="${fromHundredths(a.subtotal - a.discount)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${fromHundredths(a.tax)}"/></cfdi:Traslados></cfdi:Impuestos>
<cfdi:Complemento><tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${uuid}" FechaTimbrado="2026-12-29T13:19:16" RfcProvCertif="SPR190613I52" SelloCFD="${SEAL}" NoCertificadoSAT="30001000000500003456" SelloSAT="${SEAL}"/></cfdi:Complemento>
</cfdi:Comprobante>`
}

type Stored = ProviderInvoice & { draft: ProviderDraft }

/** Proveedor de mentira, en memoria. Las banderas provocan cada tropiezo una sola vez. */
export function createFakeInvoicing() {
  const stored = new Map<string, Stored>()
  let sequence = 0
  const next: {
    /** Rechaza el timbrado con este mensaje. */
    reject?: string
    /** Timbra pero la respuesta se pierde; `lost` además no contesta al preguntar. */
    timeout?: 'stamped' | 'lost'
    /** Suma estos centavos al total del borrador. */
    skew?: number
    /** El cliente tiene que aceptar la cancelación. */
    askCustomer?: boolean
  } = {}
  let offline = 0
  const find = (id: string) => {
    if (offline > 0) {
      offline--
      throw new ProviderError('unknown', 'Facturapi no contestó')
    }
    const i = stored.get(id)
    if (!i) throw new ProviderError('rejected', 'No existe')
    return i
  }
  const view = ({ draft: _draft, ...i }: Stored): ProviderInvoice => ({ ...i })

  const provider: InvoicingProvider = {
    async createDraft(draft) {
      const id = `inv_${++sequence}`
      const total = fromHundredths(amounts(draft).total + (next.skew ?? 0))
      next.skew = undefined
      stored.set(id, { id, status: 'draft', cancelRequested: false, total, uuid: null, test: true, draft })
      return view(stored.get(id)!)
    },
    async deleteDraft(id) {
      if (find(id).status !== 'draft') throw new ProviderError('rejected', 'No es un borrador')
      stored.delete(id)
    },
    async stamp(id) {
      const i = find(id)
      if (next.reject) {
        const message = next.reject
        next.reject = undefined
        throw new ProviderError('rejected', message)
      }
      i.status = 'valid'
      i.uuid = `AAAAAAAA-1111-4222-8333-${String(sequence).padStart(12, '0')}`
      if (next.timeout) {
        offline = next.timeout === 'lost' ? 1 : 0
        next.timeout = undefined
        throw new ProviderError('unknown', 'Facturapi no contestó')
      }
      return view(i)
    },
    get: async (id) => view(find(id)),
    refresh: async (id) => view(find(id)),
    async cancel(id, _motive: CancelMotive) {
      const i = find(id)
      if (next.askCustomer) {
        next.askCustomer = undefined
        i.cancelRequested = true
      } else i.status = 'canceled'
      return view(i)
    },
    async xml(id) {
      const i = find(id)
      return fakeCfdi(i.draft, i.uuid!)
    },
    searchProducts: async (q) => (q.includes('filtro') ? [{ key: '40161513', description: 'Filtros de aceite' }] : []),
  }
  return {
    provider,
    next,
    /** Facturas que existen allá. */
    list: () => [...stored.values()],
    /** El cliente contesta a la cancelación. */
    answer(accept: boolean) {
      for (const i of stored.values()) {
        if (!i.cancelRequested) continue
        i.cancelRequested = false
        if (accept) i.status = 'canceled'
      }
    },
  }
}

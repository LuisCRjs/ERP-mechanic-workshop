import { type CancelMotive, type Csd, fromHundredths, toHundredths } from '@erp/shared'
import { type InvoicingProvider, type ProviderDraft, ProviderError, type ProviderInvoice, type ProviderPaymentDraft } from '../src/modules/invoices/provider.ts'

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
/** La que acepta el proveedor de mentira. */
export const CSD_PASSWORD = '12345678a'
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

export function fakePaymentCfdi(d: ProviderPaymentDraft, uuid: string): string {
  const r = d.receiver
  const i = d.invoice
  const remaining = fromHundredths(toHundredths(i.previousBalance) - toHundredths(i.amount))
  const [tax] = i.taxes
  const iva = (tax!.base * tax!.rate).toFixed(2)
  return `<?xml version="1.0" encoding="utf-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="4.0" Serie="${d.series}" Folio="${d.folio}" Fecha="2026-12-29T13:19:00" Sello="${SEAL}" NoCertificado="30001000000500003416" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="29000">
<cfdi:Emisor Rfc="EKU9003173C9" Nombre="ESCUELA KEMPER URGATE" RegimenFiscal="601"/>
<cfdi:Receptor Rfc="${escape(r.rfc)}" Nombre="${escape(r.legalName)}" DomicilioFiscalReceptor="${r.postalCode}" RegimenFiscalReceptor="${r.taxRegime}" UsoCFDI="CP01"/>
<cfdi:Conceptos><cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/></cfdi:Conceptos>
<cfdi:Complemento><pago20:Pagos Version="2.0"><pago20:Totales TotalTrasladosBaseIVA16="${tax!.base.toFixed(2)}" TotalTrasladosImpuestoIVA16="${iva}" MontoTotalPagos="${i.amount}"/><pago20:Pago FechaPago="${d.paidAt.toISOString().slice(0, 19)}" FormaDePagoP="${d.paymentForm}" MonedaP="MXN" TipoCambioP="1" Monto="${i.amount}"><pago20:DoctoRelacionado IdDocumento="${i.uuid}" Serie="${i.series}" Folio="${i.folio}" MonedaDR="MXN" EquivalenciaDR="1" NumParcialidad="${i.installment}" ImpSaldoAnt="${i.previousBalance}" ImpPagado="${i.amount}" ImpSaldoInsoluto="${remaining}" ObjetoImpDR="02"><pago20:ImpuestosDR><pago20:TrasladosDR><pago20:TrasladoDR BaseDR="${tax!.base}" ImpuestoDR="002" TipoFactorDR="Tasa" TasaOCuotaDR="0.160000" ImporteDR="${iva}"/></pago20:TrasladosDR></pago20:ImpuestosDR></pago20:DoctoRelacionado></pago20:Pago></pago20:Pagos><tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${uuid}" FechaTimbrado="2026-12-29T13:19:16" RfcProvCertif="SPR190613I52" SelloCFD="${SEAL}" NoCertificadoSAT="30001000000500003456" SelloSAT="${SEAL}"/></cfdi:Complemento>
</cfdi:Comprobante>`
}

type Stored = ProviderInvoice & { draft: ProviderDraft; payment?: undefined } | (ProviderInvoice & { draft?: undefined; payment: ProviderPaymentDraft })

/** Proveedor de mentira, en memoria. Las banderas provocan cada tropiezo una sola vez. */
export function createFakeInvoicing() {
  const stored = new Map<string, Stored>()
  let sequence = 0
  let csd: Csd | null = null
  const next: {
    /** Rechaza el timbrado con este mensaje. */
    reject?: string
    /** Timbra pero la respuesta se pierde; `lost` además no contesta al preguntar. */
    timeout?: 'stamped' | 'lost'
    /** Suma estos centavos al total del borrador. */
    skew?: number
    /** Lo que se debe de la factura allá no es lo mismo que aquí, por estos centavos. */
    balanceSkew?: number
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
  const view = ({ draft: _draft, payment: _payment, ...i }: Stored): ProviderInvoice => ({ ...i })

  const provider: InvoicingProvider = {
    async createDraft(draft) {
      const id = `inv_${++sequence}`
      const total = fromHundredths(amounts(draft).total + (next.skew ?? 0))
      next.skew = undefined
      stored.set(id, { id, status: 'draft', cancelRequested: false, total, uuid: null, test: true, draft })
      return view(stored.get(id)!)
    },
    async paymentSummary(id, amount) {
      const i = find(id)
      if (i.status !== 'valid' || i.draft?.paymentMethod !== 'PPD') throw new ProviderError('rejected', 'La factura no acepta pagos')
      const own = [...stored.values()].filter((s) => s.uuid && s.payment?.invoice.uuid === i.uuid)
      const paid = own.flatMap((s) => (s.status === 'valid' ? [toHundredths(s.payment!.invoice.amount)] : []))
      const balance = toHundredths(i.total) - paid.reduce((a, b) => a + b, 0) + (next.balanceSkew ?? 0)
      next.balanceSkew = undefined
      const base = Math.round((toHundredths(amount) / 1.16)) / 100
      return { uuid: i.uuid!, // Como el real: también cuenta los cancelados.
        installment: own.length + 1, previousBalance: fromHundredths(balance), amount, taxes: [{ type: 'IVA', factor: 'Tasa', rate: 0.16, base, withholding: false }] }
    },
    async createPaymentDraft(payment) {
      const id = `inv_${++sequence}`
      stored.set(id, { id, status: 'draft', cancelRequested: false, total: '0.00', uuid: null, test: true, payment })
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
      return i.payment ? fakePaymentCfdi(i.payment, i.uuid!) : fakeCfdi(i.draft, i.uuid!)
    },
    live: true,
    certificate: async () => csd,
    async uploadCertificate({ password }) {
      if (password !== CSD_PASSWORD) throw new ProviderError('rejected', 'La contraseña no es la de la llave')
      csd = { rfc: 'CACX7605101P8', serialNumber: '30001000000500003416', expiresAt: new Date('2030-01-15T18:00:00Z') }
      return csd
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

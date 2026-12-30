import { formatComplementNumber, formatMoney, formatOrderNumber, PAYMENT_FORM_LABELS, satLabel, TAX_REGIME_LABELS, vehicleLabel } from '@erp/shared'
import { issuerParty, PdfSheet, pdfDateTime, type TableColumn } from '../../lib/pdf/document.ts'
import { amountInWords } from '../../lib/pdf/words.ts'
import type { OrderDocument } from '../orders/order-pdf.ts'
import type { Cfdi } from './cfdi.ts'
import { drawFiscalFooter } from './invoice-pdf.ts'

const COLUMNS: TableColumn[] = [
  { title: 'Factura', width: 74 },
  { title: 'Folio fiscal', width: 0 },
  { title: 'Pago', width: 36, align: 'right' },
  { title: 'Se debía', width: 74, align: 'right' },
  { title: 'Pagó', width: 74, align: 'right' },
  { title: 'Falta', width: 74, align: 'right' },
]

/** Folio con el formato de aquí si lo trae el XML: "FAC" y "12" → "FAC-000012". */
const invoiceFolio = (series: string, folio: string) => [series, folio.padStart(6, '0')].filter(Boolean).join('-')

/** Representación impresa del complemento de pago: qué factura se pagó, cuánto y cuánto falta. */
export function renderComplementPdf({
  cfdi,
  number,
  createdBy,
  stampedAt,
  test,
  cancelled,
  showVehicle,
  document: { order, workshop, logo, vehicle },
}: {
  cfdi: Cfdi
  number: number
  createdBy: string
  stampedAt: Date
  test: boolean
  cancelled: boolean
  /** Lo que se eligió en su factura. */
  showVehicle: boolean
  document: OrderDocument
}): Promise<Buffer> {
  const folio = formatComplementNumber(number)
  const sheet = new PdfSheet({ title: `Complemento de pago ${folio}`, workshop, watermark: cancelled ? 'CANCELADO' : test ? 'SIN VALIDEZ FISCAL' : null })
  const [payment] = cfdi.payments
  if (!payment) throw new Error('El CFDI no es un complemento de pago')
  sheet.header({
    logo,
    title: 'Complemento de pago',
    folio,
    columns: 2,
    details: [
      { label: 'Folio fiscal', value: cfdi.stamp.uuid },
      { label: 'Fecha', value: pdfDateTime(stampedAt) },
      { label: 'Fecha de pago', value: payment.date.slice(0, 10).split('-').reverse().join('/') },
      { label: 'Forma de pago', value: satLabel(payment.form, PAYMENT_FORM_LABELS) },
      { label: 'Registró', value: createdBy },
    ],
  })
  sheet.parties(
    issuerParty({ ...workshop, legalName: cfdi.issuer.name, rfc: cfdi.issuer.rfc }, [
      { label: 'Lugar de expedición', value: cfdi.expeditionPlace },
      { label: 'Régimen Fiscal', value: satLabel(cfdi.issuer.regime, TAX_REGIME_LABELS) },
    ]),
    {
      name: cfdi.receiver.name,
      lines: [cfdi.receiver.rfc, `C.P. ${cfdi.receiver.postalCode}`, { label: 'Régimen Fiscal', value: satLabel(cfdi.receiver.regime, TAX_REGIME_LABELS) }],
    },
  )
  sheet.table(
    COLUMNS,
    payment.documents.map((d) => [invoiceFolio(d.series, d.folio), d.uuid, d.installment, formatMoney(d.previous), formatMoney(d.paid), formatMoney(d.remaining)]),
    '',
  )
  const tax = payment.documents.reduce((s, d) => s + Number(d.tax), 0)
  sheet.totals(
    [
      { label: 'Cantidad con letra', value: amountInWords(payment.amount) },
      { label: 'Orden de servicio', value: formatOrderNumber(order.number) },
      ...(showVehicle ? [{ label: 'Vehículo', value: [vehicleLabel(vehicle), vehicle.plates && `[${vehicle.plates}]`].filter(Boolean).join(' ') }] : []),
    ],
    [
      { label: 'IVA incluido', value: formatMoney(tax.toFixed(2)) },
      { label: 'Total pagado', value: formatMoney(payment.amount) },
    ],
  )
  drawFiscalFooter(sheet, cfdi, test)
  return sheet.end()
}

import {
  CFDI_USE_LABELS,
  formatInvoiceNumber,
  formatMoney,
  formatOrderNumber,
  formatPhone,
  formatQuantity,
  INVOICE_PAYMENT_METHODS,
  IVA_RATE_PERCENT,
  PAYMENT_FORM_LABELS,
  type PaymentForm,
  TAX_REGIME_LABELS,
  type TaxRegime,
  vehicleLabel,
} from '@erp/shared'
import qrcode from 'qrcode-generator'
import { issuerParty, PdfSheet, pdfDateTime, type TableColumn } from '../../lib/pdf/document.ts'
import { amountInWords } from '../../lib/pdf/words.ts'
import { discountPercent, formatKm, type OrderDocument } from '../orders/order-pdf.ts'
import { type Cfdi, stampString, verificationUrl } from './cfdi.ts'

const COLUMNS: TableColumn[] = [
  { title: 'ClaveProdServ', width: 72 },
  { title: 'Cantidad', width: 50 },
  { title: 'U.M.', width: 48 },
  { title: 'Descripción', width: 0 },
  { title: 'Precio unit.', width: 64, align: 'right' },
  { title: 'Impuestos', width: 58, align: 'right' },
  { title: '% Desc.', width: 46, align: 'right' },
  { title: 'Importe', width: 66, align: 'right' },
]

/** Clave del SAT con su nombre: "601 General de Ley Personas Morales". */
export const named = (key: string, labels: Record<string, string>) => [key, labels[key]].filter(Boolean).join(' ')
const PAYMENT_METHOD_NAMES: Record<(typeof INVOICE_PAYMENT_METHODS)[number], string> = {
  PUE: 'Pago en una sola exhibición',
  PPD: 'Pago en parcialidades o diferido',
}
const VOUCHER_TYPES: Record<string, string> = { I: 'Ingreso', E: 'Egreso', P: 'Pago' }

function drawQr(sheet: PdfSheet, text: string, x: number, y: number, size: number) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const cell = size / n
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) sheet.doc.rect(x + c * cell, y + r * cell, cell + 0.05, cell + 0.05)
  }
  sheet.doc.fill('black')
}

/** Sellos, certificados y código QR: lo que lleva impreso cualquier CFDI. */
export function drawFiscalFooter(sheet: PdfSheet, cfdi: Cfdi, test: boolean) {
  // Sellos.
  for (const [title, text] of [
    ['Sello Digital del Emisor', cfdi.issuerSeal],
    ['Sello Digital del SAT', cfdi.stamp.satSeal],
    ['Cadena Original', stampString(cfdi)],
  ] as const) {
    const height = sheet.font(false, 6).heightOfString(text, { width: sheet.width - 8 })
    sheet.ensure(height + 20)
    sheet.bar([{ title, width: sheet.width, align: 'center' }], { size: 8, height: 14 })
    const top = sheet.y
    sheet.font(false, 6).text(text, sheet.left + 4, top + 3, { width: sheet.width - 8, align: 'center' })
    sheet.box(top, top + height + 6)
    sheet.y = top + height + 6
  }

  sheet.ensure(64 + 92)
  const top = sheet.y
  const half = sheet.width / 2
  const end = Math.max(
    sheet.lines(
      sheet.left + 4,
      top + 4,
      half - 8,
      [
        { label: 'Certificado SAT', value: cfdi.stamp.satCertificate },
        { label: 'Certificado del emisor', value: cfdi.issuerCertificate },
        { label: 'Fecha certificación', value: cfdi.stamp.date },
        { label: 'Versión CFDI', value: cfdi.version },
      ],
      { size: 8 },
    ),
    sheet.lines(
      sheet.left + half + 4,
      top + 4,
      half - 8,
      [
        { label: 'Uso del comprobante', value: named(cfdi.receiver.use, { ...CFDI_USE_LABELS, CP01: 'Pagos' }) },
        { label: 'Tipo comprobante', value: VOUCHER_TYPES[cfdi.type] ?? cfdi.type },
        { label: 'Moneda', value: cfdi.currency },
      ],
      { size: 8 },
    ),
  )
  sheet.box(top, end + 1, [half])
  sheet.y = end + 9
  drawQr(sheet, verificationUrl(cfdi), sheet.left + 4, sheet.y, 80)
  sheet
    .font(true, 9)
    .text(test ? 'Documento de prueba: no tiene validez fiscal' : 'Este documento es una representación impresa de un CFDI', sheet.left + 98, sheet.y + 34)
}

/** Representación impresa del CFDI, con los datos de la orden que ampara. */
export function renderInvoicePdf({
  cfdi,
  number,
  createdBy,
  stampedAt,
  test,
  cancelled,
  showVehicle,
  document: { order, workshop, logo, customer, vehicle },
}: {
  cfdi: Cfdi
  number: number
  createdBy: string
  stampedAt: Date
  test: boolean
  cancelled: boolean
  showVehicle: boolean
  document: OrderDocument
}): Promise<Buffer> {
  const folio = formatInvoiceNumber(number)
  const sheet = new PdfSheet({ title: `Factura ${folio}`, workshop, watermark: cancelled ? 'CANCELADA' : test ? 'SIN VALIDEZ FISCAL' : null })
  const now = cfdi.paymentMethod === 'PUE'
  sheet.header({
    logo,
    title: 'Factura',
    folio,
    columns: 2,
    details: [
      { label: 'Folio fiscal', value: cfdi.stamp.uuid },
      { label: 'Fecha', value: pdfDateTime(stampedAt) },
      { label: 'Registró', value: createdBy },
      { label: 'Forma de pago', value: named(cfdi.paymentForm, PAYMENT_FORM_LABELS as Record<PaymentForm, string>) },
      { label: 'Término de pago', value: now ? 'Pago inmediato' : 'Crédito' },
      { label: 'Condición', value: 'Venta' },
      { label: 'Método de pago', value: named(cfdi.paymentMethod, PAYMENT_METHOD_NAMES) },
    ],
  })
  sheet.parties(
    issuerParty({ ...workshop, legalName: cfdi.issuer.name, rfc: cfdi.issuer.rfc }, [
      { label: 'Lugar de expedición', value: cfdi.expeditionPlace },
      { label: 'Régimen Fiscal', value: named(cfdi.issuer.regime, TAX_REGIME_LABELS as Record<TaxRegime, string>) },
    ]),
    {
      name: cfdi.receiver.name,
      lines: [
        cfdi.receiver.rfc,
        customer.address,
        `C.P. ${cfdi.receiver.postalCode}`,
        customer.phone && `TEL: ${formatPhone(customer.phone)}`,
        { label: 'Régimen Fiscal', value: named(cfdi.receiver.regime, TAX_REGIME_LABELS as Record<TaxRegime, string>) },
      ],
    },
  )
  sheet.table(
    COLUMNS,
    cfdi.lines.map((l) => [
      l.productKey,
      formatQuantity(trimDecimals(l.quantity)),
      l.unit,
      l.description,
      formatMoney(l.unitPrice),
      formatMoney(l.tax),
      `${formatQuantity(discountPercent(l.amount, l.discount))}%`,
      formatMoney(l.amount),
    ]),
    '',
  )
  const details = [vehicle.color, vehicle.engine].filter(Boolean).join(' ')
  sheet.totals(
    [
      { label: 'Cantidad con letra', value: amountInWords(cfdi.total) },
      { label: 'Orden de servicio', value: formatOrderNumber(order.number) },
      ...(showVehicle
        ? [
            { label: 'KMS', value: formatKm(order.mileage) },
            {
              label: 'Vehículo',
              value: [vehicle.vin && `VIN ${vehicle.vin}`, vehicleLabel(vehicle), details, vehicle.plates && `[${vehicle.plates}]`].filter(Boolean).join(' '),
            },
          ]
        : []),
      ...(order.reason ? [{ label: 'Comentarios', value: order.reason }] : []),
    ],
    [
      { label: 'Subtotal', value: formatMoney(cfdi.subtotal) },
      { label: 'Descuento', value: formatMoney(cfdi.discount) },
      { label: `IVA ${IVA_RATE_PERCENT}%`, value: formatMoney(cfdi.tax) },
      { label: 'Total', value: formatMoney(cfdi.total) },
    ],
  )

  drawFiscalFooter(sheet, cfdi, test)
  return sheet.end()
}

/** "1.000000" → "1.000": las cantidades de aquí llevan hasta 3 decimales. */
const trimDecimals = (q: string) => Number(q).toFixed(3)

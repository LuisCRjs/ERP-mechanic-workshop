import {
  brandPalette,
  formatMoney,
  formatOrderNumber,
  formatPhone,
  formatQuantity,
  IVA_RATE_PERCENT,
  type OrderDetail,
  type OrderItem,
  toHundredths,
  vehicleLabel,
  type Workshop,
} from '@erp/shared'
import * as pdfkit from 'pdfkit'
import Helvetica from 'pdfkit/standard-fonts/Helvetica'
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold'

const PDFDocument = pdfkit.default

/*
 * Empaquetada con esbuild, pdfkit no encuentra sus fuentes en su carpeta: se
 * importan las que usa la cotización y se registran (ver scripts/build.mjs).
 */
;(pdfkit as unknown as { registerStdFonts: (...fonts: object[]) => void }).registerStdFonts(Helvetica, HelveticaBold)

const TIME_ZONE = 'America/Mexico_City'
const longDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: TIME_ZONE })
const integer = new Intl.NumberFormat('es-MX')

const MARGIN = 40
const GRAY = '#6b7280'
const LIGHT = '#f3f4f6'
const BORDER = '#d1d5db'

/** Columnas de la tabla de partidas (ancho total 532 = carta − márgenes). */
const COLUMNS = [
  { key: 'description', title: 'Descripción', width: 222, align: 'left' },
  { key: 'kind', title: 'Tipo', width: 80, align: 'left' },
  { key: 'quantity', title: 'Cant.', width: 50, align: 'right' },
  { key: 'unitPrice', title: 'P. unitario', width: 70, align: 'right' },
  { key: 'discount', title: 'Desc.', width: 40, align: 'right' },
  { key: 'amount', title: 'Importe', width: 70, align: 'right' },
] as const
type ColumnKey = (typeof COLUMNS)[number]['key']

function itemCells(item: OrderItem): Record<ColumnKey, string> {
  const hourly = item.laborMode === 'hourly'
  return {
    description: item.description,
    kind: item.kind === 'part' ? 'Refacción' : hourly ? 'M. de obra (h)' : 'Mano de obra',
    quantity: `${formatQuantity(item.quantity)}${hourly ? ' h' : ''}`,
    unitPrice: formatMoney(item.unitPrice),
    discount: toHundredths(item.discountPercent) ? `${formatQuantity(item.discountPercent)}%` : '',
    amount: formatMoney(item.netAmount),
  }
}

/**
 * Cotización en PDF (carta): datos y logo del taller, cliente, vehículo, motivo,
 * partidas, totales con IVA, vigencia y condiciones.
 */
export function renderQuotePdf({
  order,
  workshop,
  logo,
  now = new Date(),
}: {
  order: OrderDetail
  workshop: Workshop
  logo: Buffer | null
  now?: Date
}): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'LETTER',
    margin: MARGIN,
    info: { Title: `Cotización ${formatOrderNumber(order.number)}`, Author: workshop.name },
  })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  const right = doc.page.width - MARGIN
  const width = right - MARGIN
  const bottom = () => doc.page.height - MARGIN
  // Color de marca: título, encabezado de la tabla y línea del total. Sin color, gris y negro.
  const brand = workshop.brandColor ? brandPalette(workshop.brandColor).light : null
  const ACCENT = brand?.['--brand'] ?? 'black'
  const HEADER_BG = brand?.['--brand-soft'] ?? LIGHT

  // Encabezado: logo + datos del taller a la izquierda; folio y fechas a la derecha.
  let infoX = MARGIN
  if (logo) {
    try {
      doc.image(logo, MARGIN, MARGIN, { fit: [110, 60] })
      infoX = MARGIN + 122
    } catch {
      // Logo dañado: se omite en lugar de fallar la cotización.
    }
  }
  doc.font('Helvetica-Bold').fontSize(14).fillColor('black').text(workshop.name, infoX, MARGIN, { width: 260 })
  doc.font('Helvetica').fontSize(9).fillColor(GRAY)
  for (const line of [
    workshop.address,
    workshop.phone && `Tel. ${formatPhone(workshop.phone)}`,
    workshop.rfc && `RFC ${workshop.rfc}`,
  ]) {
    if (line) doc.text(line, infoX, undefined, { width: 260 })
  }
  const headerBottom = Math.max(doc.y, MARGIN + 60)

  const validUntil = new Date(now.getTime() + workshop.quoteValidityDays * 86_400_000)
  doc.font('Helvetica-Bold').fontSize(18).fillColor(ACCENT).text('COTIZACIÓN', MARGIN, MARGIN, { width, align: 'right' })
  doc.font('Helvetica-Bold').fontSize(11).fillColor('black').text(formatOrderNumber(order.number), { width, align: 'right' })
  doc.font('Helvetica').fontSize(9).fillColor(GRAY)
  doc.text(`Fecha: ${longDate.format(now)}`, { width, align: 'right' })
  doc.text(`Válida hasta: ${longDate.format(validUntil)}`, { width, align: 'right' })

  let y = Math.max(headerBottom, doc.y) + 14
  doc.moveTo(MARGIN, y).lineTo(right, y).strokeColor(BORDER).lineWidth(1).stroke()
  y += 12

  // Cliente y vehículo, en dos columnas.
  const half = (width - 20) / 2
  const block = (x: number, title: string, lines: string[]) => {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(GRAY).text(title.toUpperCase(), x, y, { width: half })
    doc.font('Helvetica').fontSize(10).fillColor('black')
    for (const line of lines) doc.text(line, x, undefined, { width: half })
    return doc.y
  }
  const v = order.vehicle
  const afterCustomer = block(MARGIN, 'Cliente', [order.customer.name, ...(order.customer.phone ? [`Tel. ${formatPhone(order.customer.phone)}`] : [])])
  const afterVehicle = block(MARGIN + half + 20, 'Vehículo', [
    vehicleLabel(v),
    [v.plates && `Placas ${v.plates}`, `${integer.format(order.mileage)} km`].filter(Boolean).join(' · '),
    ...(v.unitNumber ? [`No. económico ${v.unitNumber}`] : []),
    ...(v.vin ? [`VIN ${v.vin}`] : []),
  ])
  y = Math.max(afterCustomer, afterVehicle) + 12

  if (order.reason) {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(GRAY).text('MOTIVO', MARGIN, y, { width })
    doc.font('Helvetica').fontSize(10).fillColor('black').text(order.reason, { width })
    y = doc.y + 12
  }

  // Tabla de partidas.
  const PAD = 4
  const drawHeader = () => {
    doc.rect(MARGIN, y, width, 18).fill(HEADER_BG)
    let x = MARGIN
    doc.font('Helvetica-Bold').fontSize(8).fillColor(ACCENT)
    for (const col of COLUMNS) {
      doc.text(col.title, x + PAD, y + 5, { width: col.width - PAD * 2, align: col.align })
      x += col.width
    }
    y += 18
  }
  drawHeader()

  const { items, totals } = order.quote
  if (items.length === 0) {
    doc.font('Helvetica').fontSize(9).fillColor(GRAY).text('Sin partidas.', MARGIN + PAD, y + 6, { width })
    y = doc.y + 6
  }
  doc.font('Helvetica').fontSize(9)
  for (const item of items) {
    const cells = itemCells(item)
    const rowHeight =
      Math.max(...COLUMNS.map((col) => doc.heightOfString(cells[col.key], { width: col.width - PAD * 2 }))) + PAD * 2
    if (y + rowHeight > bottom() - 120) {
      doc.addPage()
      y = MARGIN
      drawHeader()
      doc.font('Helvetica').fontSize(9)
    }
    let x = MARGIN
    doc.fillColor('black')
    for (const col of COLUMNS) {
      doc.text(cells[col.key], x + PAD, y + PAD, { width: col.width - PAD * 2, align: col.align })
      x += col.width
    }
    y += rowHeight
    doc.moveTo(MARGIN, y).lineTo(right, y).strokeColor(BORDER).lineWidth(0.5).stroke()
  }

  // Totales, alineados a la derecha.
  y += 10
  const discounts = toHundredths(totals.itemDiscounts) + toHundredths(totals.orderDiscount)
  const rows: [string, string, boolean][] = [
    ['Subtotal', formatMoney(totals.subtotal), false],
    ...(toHundredths(totals.itemDiscounts)
      ? ([['Descuento por renglón', `-${formatMoney(totals.itemDiscounts)}`, false]] as [string, string, boolean][])
      : []),
    ...(toHundredths(totals.orderDiscount)
      ? ([['Descuento general', `-${formatMoney(totals.orderDiscount)}`, false]] as [string, string, boolean][])
      : []),
    ...(discounts
      ? ([
          ['Subtotal con descuento', formatMoney(totals.taxableAmount), false],
        ] as [string, string, boolean][])
      : []),
    [`IVA ${IVA_RATE_PERCENT}%`, formatMoney(totals.tax), false],
    ['Total', formatMoney(totals.total), true],
  ]
  const labelX = right - 230
  for (const [label, value, strong] of rows) {
    if (strong) {
      doc.moveTo(labelX, y).lineTo(right, y).strokeColor(ACCENT).lineWidth(1).stroke()
      y += 4
    }
    doc.font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 11 : 9).fillColor('black')
    doc.text(label, labelX, y, { width: 130 })
    doc.text(value, labelX + 130, y, { width: 100, align: 'right' })
    y = doc.y + 3
  }

  // Pie: moneda, vigencia y condiciones.
  y += 16
  doc.font('Helvetica').fontSize(8).fillColor(GRAY)
  doc.text(
    `Precios en pesos mexicanos (MXN). Cotización válida por ${workshop.quoteValidityDays} ${
      workshop.quoteValidityDays === 1 ? 'día' : 'días'
    }.`,
    MARGIN,
    y,
    { width },
  )
  if (workshop.quoteTerms) doc.moveDown(0.5).text(workshop.quoteTerms, { width })

  doc.end()
  return done
}

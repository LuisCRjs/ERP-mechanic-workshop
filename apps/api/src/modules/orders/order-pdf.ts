import {
  BELONGING_LABELS,
  BELONGINGS,
  type Customer,
  formatMoney,
  formatOrderNumber,
  formatPhone,
  formatQuantity,
  fromHundredths,
  invoiceAmounts,
  IVA_RATE_PERCENT,
  type OrderDetail,
  type OrderItem,
  toHundredths,
  type Vehicle,
  type Workshop,
} from '@erp/shared'
import { issuerParty, type Labeled, PdfSheet, pdfDateTime, type TableColumn } from '../../lib/pdf/document.ts'
import { amountInWords } from '../../lib/pdf/words.ts'
import { drawCarViews, drawFuelGauge } from './reception-sketch.ts'

/** Lo que llevan los documentos de una orden. */
export type OrderDocument = {
  order: OrderDetail
  workshop: Workshop
  logo: Buffer | null
  customer: Pick<Customer, 'name' | 'rfc' | 'address' | 'postalCode' | 'phone'>
  vehicle: Pick<Vehicle, 'make' | 'model' | 'year' | 'color' | 'engine' | 'plates' | 'vin' | 'unitNumber'>
  /** Unidad de cada refacción del catálogo ("Pieza", "Litro"), por id. */
  units: Map<string, string>
}

const integer = new Intl.NumberFormat('es-MX')
const day = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'America/Mexico_City' })
export const formatKm = (km: number) => integer.format(km)

const COLUMNS: TableColumn[] = [
  { title: 'Cantidad', width: 52 },
  { title: 'U.M.', width: 52 },
  { title: 'Descripción', width: 0 },
  { title: 'Precio unit.', width: 68, align: 'right' },
  { title: 'Impuestos', width: 60, align: 'right' },
  { title: '% Desc.', width: 46, align: 'right' },
  { title: 'Importe', width: 70, align: 'right' },
]

const unitOf = (item: OrderItem, units: Map<string, string>) =>
  item.kind === 'part' ? ((item.partId && units.get(item.partId)) ?? 'Pieza') : item.laborMode === 'hourly' ? 'Hora' : 'Servicio'

/** Porcentaje que representa un descuento en pesos. */
export const discountPercent = (amount: string, discount: string) => {
  const n = toHundredths(amount)
  return n ? fromHundredths(Math.round((toHundredths(discount) * 10_000) / n)) : '0.00'
}

/** Como en la factura: el descuento general va repartido en los renglones, y el IVA ya lo trae restado. */
function itemRows({ quote }: OrderDetail, units: Map<string, string>) {
  const amounts = invoiceAmounts(quote.items, quote.discount, quote.totals.orderDiscount)
  return quote.items.map((item, i) => {
    // Sin importe que cobrar (de cortesía): todo es descuento.
    const discount = amounts[i]?.discount ?? item.amount
    const net = toHundredths(item.amount) - toHundredths(discount)
    return [
      formatQuantity(item.quantity),
      unitOf(item, units),
      item.description,
      formatMoney(item.unitPrice),
      formatMoney(fromHundredths(Math.round((net * IVA_RATE_PERCENT) / 100))),
      `${formatQuantity(discountPercent(item.amount, discount))}%`,
      formatMoney(item.amount),
    ]
  })
}

export function drawVehicle(sheet: PdfSheet, { order, vehicle }: OrderDocument) {
  sheet.fields([
    { label: '# Económ.', value: vehicle.unitNumber, share: 20 },
    { label: 'Marca', value: vehicle.make, share: 23 },
    { label: 'Modelo', value: vehicle.model, share: 27 },
    { label: 'Año', value: vehicle.year ? String(vehicle.year) : null, share: 13 },
    { label: 'Color', value: vehicle.color, share: 17 },
  ])
  sheet.fields([
    { label: 'Serie', value: vehicle.vin, share: 30 },
    { label: 'KMS', value: formatKm(order.mileage), share: 18 },
    { label: 'Motor', value: vehicle.engine, share: 30 },
    { label: 'Placas', value: vehicle.plates, share: 22 },
  ])
}

export function drawHead(
  sheet: PdfSheet,
  d: OrderDocument,
  { title, folio = formatOrderNumber(d.order.number), date = pdfDateTime(d.order.createdAt), details = [] }: { title: string; folio?: string; date?: string; details?: Labeled[] },
) {
  const { order, workshop, customer } = d
  sheet.header({ logo: d.logo, title, folio, details: [{ label: 'Fecha', value: date }, { label: 'Registró', value: order.receivedBy.name }, ...details] })
  sheet.parties(issuerParty(workshop), {
    name: customer.name,
    lines: [
      customer.rfc,
      customer.address,
      customer.postalCode && !customer.address?.includes(customer.postalCode) && `C.P. ${customer.postalCode}`,
      customer.phone && `TEL: ${formatPhone(customer.phone)}`,
    ],
  })
}

export function drawItemsAndTotals(sheet: PdfSheet, { order, units }: OrderDocument, notes: Labeled[], empty: string) {
  const { items, totals } = order.quote
  sheet.table(COLUMNS, itemRows(order, units), empty)
  if (items.length === 0) return
  // Como en la factura: los importes van antes de descuentos y todo el descuento se resta junto.
  const discount = fromHundredths(toHundredths(totals.itemDiscounts) + toHundredths(totals.orderDiscount))
  sheet.totals(
    [{ label: 'Cantidad con letra', value: amountInWords(totals.total) }, ...notes],
    [
      { label: 'Subtotal', value: formatMoney(totals.subtotal) },
      { label: 'Descuento', value: formatMoney(discount) },
      { label: `IVA ${IVA_RATE_PERCENT}%`, value: formatMoney(totals.tax) },
      { label: 'Total', value: formatMoney(totals.total) },
    ],
  )
}

/** Cotización de la orden: lo que se le va a hacer al vehículo y cuánto cuesta. */
export function renderQuotePdf(d: OrderDocument & { now?: Date }): Promise<Buffer> {
  const { order, workshop, now = new Date() } = d
  const sheet = new PdfSheet({ title: `Cotización ${formatOrderNumber(order.number)}`, workshop })
  const validUntil = new Date(now.getTime() + workshop.quoteValidityDays * 86_400_000)
  drawHead(sheet, d, { title: 'Cotización de la orden de Servicio', details: [{ label: 'Válida hasta', value: day.format(validUntil) }] })
  drawVehicle(sheet, d)
  drawItemsAndTotals(sheet, d, order.reason ? [{ label: 'Comentarios', value: order.reason }] : [], 'Todavía no se agrega nada.')
  if (workshop.quoteTerms) {
    const height = sheet.font(false, 8).heightOfString(workshop.quoteTerms, { width: sheet.width })
    sheet.ensure(Math.min(height, 200) + 12)
    sheet.font(false, 8, '#4b5563').text(workshop.quoteTerms, sheet.left, sheet.y + 10, { width: sheet.width })
  }
  return sheet.end()
}

/** Cómo llegó el vehículo: objetos, gasolina, dibujo para marcar golpes y lo que se anotó. */
function reception(sheet: PdfSheet, { order }: OrderDocument) {
  const { doc } = sheet
  const top = sheet.y
  const columns = 3
  const gaugeWidth = 110
  const cell = (sheet.width - gaugeWidth) / columns
  const rows = Math.ceil(BELONGINGS.length / columns)
  for (const [i, b] of BELONGINGS.entries()) {
    const x = sheet.left + Math.floor(i / rows) * cell + 6
    const y = top + 7 + (i % rows) * 12
    doc.lineWidth(0.7).strokeColor('#111827').rect(x, y, 8, 8).stroke()
    if (order.belongings.includes(b)) {
      doc.lineWidth(1.3).moveTo(x + 1.5, y + 4).lineTo(x + 3.5, y + 6.5).lineTo(x + 7, y + 1.5).stroke()
    }
    sheet.font(false, 7.5).text(BELONGING_LABELS[b].toUpperCase(), x + 12, y + 1, { width: cell - 20, lineBreak: false })
  }
  drawFuelGauge(doc, sheet.right - gaugeWidth / 2, top + 48, 34, order.fuelLevel)
  const carsTop = top + 7 + rows * 12 + 6
  const carsHeight = drawCarViews(doc, sheet.left + 8, carsTop, sheet.width - 16)
  let end = carsTop + carsHeight + 6
  const seen: Labeled[] = []
  if (order.damageNotes) seen.push({ label: 'Golpes y daños', value: order.damageNotes })
  if (order.otherBelongings) seen.push({ label: 'Otros objetos', value: order.otherBelongings })
  if (seen.length) end = sheet.lines(sheet.left + 6, end, sheet.width - 12, seen)
  sheet.box(top, end + 2)
  sheet.y = end + 2
}

/** Motivo de la visita y las dos firmas del cliente. */
function signatures(sheet: PdfSheet, { order }: OrderDocument) {
  const half = sheet.width / 2
  const reason = order.reason ?? ''
  const reasonHeight = sheet.font(false, 10).heightOfString(reason || ' ', { width: sheet.width - 24 })
  sheet.ensure(reasonHeight + 26 + 86)
  const top = sheet.y
  sheet.font(true, 9).text('Motivo:', sheet.left, top + 5, { width: sheet.width, align: 'center' })
  sheet.font(false, 10).text(reason, sheet.left + 12, top + 19, { width: sheet.width - 24, align: 'center' })
  const middle = top + reasonHeight + 26
  sheet.box(top, middle)
  const end = middle + 86
  for (const [i, text] of ['SOLICITO Y ACEPTO LAS REPARACIONES ARRIBA MENCIONADAS', 'RECIBÍ Y VERIFIQUÉ LA PRESENTE ORDEN E INVENTARIO'].entries()) {
    const x = sheet.left + i * half
    sheet.doc.lineWidth(0.7).strokeColor('#111827').moveTo(x + 30, end - 32).lineTo(x + half - 30, end - 32).stroke()
    sheet.font(false, 8.5).text(text, x + 14, end - 27, { width: half - 28, align: 'center' })
  }
  sheet.box(middle, end, [half])
  sheet.y = end
}

/** Orden de servicio: la hoja que firma el cliente al dejar el vehículo. */
export function renderOrderPdf(d: OrderDocument): Promise<Buffer> {
  const sheet = new PdfSheet({ title: `Orden de servicio ${formatOrderNumber(d.order.number)}`, workshop: d.workshop })
  drawHead(sheet, d, { title: 'Orden de Servicio' })
  reception(sheet, d)
  drawVehicle(sheet, d)
  drawItemsAndTotals(sheet, d, [{ label: 'Comentarios' }, { label: 'Entregó' }], 'Todavía no se cotiza.')
  signatures(sheet, d)
  return sheet.end()
}

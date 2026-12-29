import {
  CUSTOMER_PAYMENT_METHOD_LABELS,
  type CustomerPaymentMethod,
  formatMoney,
  formatOrderNumber,
  formatSaleNoteNumber,
  fromHundredths,
  type OrderBalance,
  toHundredths,
} from '@erp/shared'
import { type Labeled, PdfSheet, pdfDateTime } from '../../lib/pdf/document.ts'
import { drawHead, drawItemsAndTotals, drawVehicle, type OrderDocument } from '../orders/order-pdf.ts'

export type SaleNoteDocument = OrderDocument & {
  note: { number: number; createdAt: Date }
  summary: OrderBalance
  /** Con qué pagó, sin repetir. */
  methods: CustomerPaymentMethod[]
}

/** Nota de venta: lo que se le hizo al vehículo, cuánto pagó y cuánto falta. */
export function renderSaleNotePdf(d: SaleNoteDocument): Promise<Buffer> {
  const { order, workshop, note, summary, methods } = d
  const folio = formatSaleNoteNumber(note.number)
  const sheet = new PdfSheet({ title: `Nota de venta ${folio}`, workshop })
  drawHead(sheet, d, {
    title: 'Nota de venta',
    folio,
    date: pdfDateTime(note.createdAt),
    details: [{ label: 'Orden', value: formatOrderNumber(order.number) }],
  })
  drawVehicle(sheet, d)
  const paid = fromHundredths(toHundredths(summary.paid) - toHundredths(summary.refunded))
  const notes: Labeled[] = [{ label: 'Pagado', value: formatMoney(paid) }]
  if (methods.length) notes.push({ label: 'Forma de pago', value: methods.map((m) => CUSTOMER_PAYMENT_METHOD_LABELS[m]).join(', ') })
  if (toHundredths(summary.balance) > 0) notes.push({ label: 'Falta por pagar', value: formatMoney(summary.balance) })
  drawItemsAndTotals(sheet, d, notes, 'No se agregó nada.')
  sheet.ensure(24)
  sheet.font(false, 8, '#4b5563').text('Este documento no es una factura.', sheet.left, sheet.y + 10, { width: sheet.width })
  return sheet.end()
}

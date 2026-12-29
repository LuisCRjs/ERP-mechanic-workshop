import {
  CLOSED_ORDER_STATUSES,
  CUSTOMER_PAYMENT_KIND_LABELS,
  type DiscountSnapshot,
  type FieldChanges,
  CANCEL_MOTIVE_LABELS,
  formatComplementNumber,
  formatInvoiceNumber,
  formatMoney,
  formatSaleNoteNumber,
  formatQuantity,
  INSPECTION_LABELS,
  INSPECTION_RESULT_LABELS,
  PHOTO_STAGE_LABELS,
  WORK_STOP_LABELS,
  ITEM_FIELD_LABELS,
  ITEM_KIND_LABELS,
  type ItemSnapshot,
  LABOR_MODE_LABELS,
  CUSTOMER_PAYMENT_METHOD_LABELS,
  type PaymentSnapshot,
  type LaborMode,
  ORDER_STATUS_LABELS,
  type OrderEvent,
  RECEPTION_FIELD_LABELS,
  receptionValueText,
  type StockLineSnapshot,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { orderHistoryQueryOptions } from './api'
import { formatDateTime } from './format'

/** Bitácora de la orden: quién hizo qué y cuándo, del más reciente al más antiguo. Se carga al abrir su pestaña. */
export function OrderHistory({ orderId }: { orderId: string }) {
  const { data, isPending, isError } = useQuery(orderHistoryQueryOptions(orderId))

  return isPending ? (
    <p className="text-sm text-muted-foreground">Cargando…</p>
  ) : isError ? (
    <p className="text-sm text-destructive">No se pudo cargar el historial.</p>
  ) : data.length === 0 ? (
    <p className="text-sm text-muted-foreground">Todavía no hay cambios en esta orden.</p>
  ) : (
    <ol aria-label="Historial" className="grid gap-4">
      {groupInspection([...data].reverse()).map(([event, ...rest]) => (
        <li key={event.id} className="grid gap-1 border-l-2 pl-4 text-sm">
          <p>
            <span className="font-medium">{event.actor.name}</span>{' '}
            {summary(event, rest)}
          </p>
          {[event, ...rest].map((e) => (
            <Details key={e.id} event={e} />
          ))}
          <time className="text-xs text-muted-foreground" dateTime={event.at.toISOString()}>
            {formatDateTime(event.at)}
          </time>
        </li>
      ))}
    </ol>
  )
}

/** La revisión se guarda punto por punto: los seguidos de la misma persona se muestran juntos. */
function groupInspection(events: OrderEvent[]): [OrderEvent, ...OrderEvent[]][] {
  const groups: [OrderEvent, ...OrderEvent[]][] = []
  for (const e of events) {
    const last = groups.at(-1)
    if (e.action === 'inspection_updated' && last?.[0].action === 'inspection_updated' && last[0].actor.id === e.actor.id) last.push(e)
    else groups.push([e])
  }
  return groups
}

const itemText = (item: ItemSnapshot) =>
  `${item.description} (${formatQuantity(item.quantity)} × ${formatMoney(item.unitPrice)}${
    Number(item.discountPercent) > 0 ? `, ${formatQuantity(item.discountPercent)}% desc.` : ''
  })`

const discountText = (d: DiscountSnapshot) =>
  d.type === 'none' || !d.value
    ? 'sin descuento'
    : d.type === 'percent'
      ? `${formatQuantity(d.value)}%`
      : formatMoney(d.value)

const paymentText = (p: PaymentSnapshot) =>
  `${CUSTOMER_PAYMENT_KIND_LABELS[p.kind].toLowerCase()} de ${formatMoney(p.amount)} (${CUSTOMER_PAYMENT_METHOD_LABELS[p.method].toLowerCase()})`

const PART_STEP_TEXT: Record<Extract<OrderEvent, { action: 'part_tracking' }>['data']['step'], string> = {
  ordered: 'pidió la pieza',
  arrived: 'recibió la pieza',
  not_arrived: 'corrigió que la pieza no ha llegado',
  cancelled: 'canceló el pedido de la pieza',
  captured: 'capturó la entrada de la pieza',
  rejected: 'reportó que la pieza no le queda',
  returned: 'devolvió la pieza',
  kept: 'dejó en almacén la pieza',
  price_kept: 'respetó el precio cotizado de la pieza',
  price_reauthorized: 'mandó a reautorizar el precio de la pieza',
}

const COMPLEMENT_CANCEL_TEXT: Record<Extract<OrderEvent, { action: 'complement_cancelled' }>['data']['result'], string> = {
  cancelled: 'canceló el complemento de pago',
  requested: 'pidió cancelar el complemento de pago',
  rejected: 'revisó la cancelación y sigue vigente el complemento de pago',
}

const INVOICE_CANCEL_TEXT: Record<Extract<OrderEvent, { action: 'invoice_cancelled' }>['data']['result'], string> = {
  cancelled: 'canceló la factura',
  requested: 'pidió cancelar la factura',
  rejected: 'revisó la cancelación y el cliente no la aceptó: sigue vigente la factura',
}

/** Frase de lo que pasó, después del nombre de quien lo hizo. */
function summary(event: OrderEvent, rest: OrderEvent[] = []): string {
  switch (event.action) {
    case 'created':
      return 'recibió el vehículo y abrió la orden'
    case 'reception_updated':
      return 'editó la recepción'
    case 'status_changed': {
      const { from, to } = event.data
      if (to === 'cancelled') return 'canceló la orden'
      if (CLOSED_ORDER_STATUSES.includes(from)) return `reabrió la orden en ${ORDER_STATUS_LABELS[to]}`
      return `cambió el estado de ${ORDER_STATUS_LABELS[from]} a ${ORDER_STATUS_LABELS[to]}`
    }
    case 'item_added':
      return `agregó ${ITEM_KIND_LABELS[event.data.item.kind].toLowerCase()}: ${itemText(event.data.item)}${
        event.data.requested ? `, pedida como «${event.data.requested}»` : ''
      }`
    case 'item_updated':
      return `cambió «${event.data.item.description}» en la cotización`
    case 'item_removed':
      return `quitó de la cotización: ${itemText(event.data.item)}`
    case 'discount_changed':
      return `cambió el descuento general de ${discountText(event.data.from)} a ${discountText(event.data.to)}`
    case 'mechanic_assigned':
      return event.data.to ? `asignó la orden a ${event.data.to}` : `quitó a ${event.data.from} de la orden`
    case 'diagnosis_updated':
      return event.data.to ? 'escribió el diagnóstico' : 'borró el diagnóstico'
    case 'quote_sent':
      return event.data.sent ? 'marcó la cotización como enviada al cliente' : 'marcó la cotización como no enviada'
    case 'pending_taken':
      return event.data.taken ? 'tomó el pendiente' : 'soltó el pendiente'
    case 'part_tracking':
      return `${PART_STEP_TEXT[event.data.step]}: ${event.data.description} × ${formatQuantity(event.data.quantity)}${
        event.data.supplier ? ` (${event.data.supplier})` : ''
      }`
    case 'work_timer':
      return event.data.step === 'paused' ? 'pausó el trabajo' : 'empezó o reanudó el trabajo'
    case 'drafts_added':
      return `${event.data.package ? `agregó el paquete «${event.data.package}»:` : 'pidió'} ${event.data.items.map((i) => `${i.description} × ${formatQuantity(i.quantity)}`).join(', ')}`
    case 'draft_removed':
      return event.data.reason ? `no agregó «${event.data.description}», que pidió el mecánico` : `quitó «${event.data.description}» de lo que faltaba elegir`
    case 'task_done':
      return `${event.data.done ? 'terminó' : 'desmarcó'}: ${event.data.description}`
    case 'inspection_updated': {
      // Un punto corregido cuenta una sola vez.
      const points = new Set([event, ...rest].map((e) => (e.action === 'inspection_updated' ? e.data.point : null)))
      return points.size === 1 ? 'revisó un punto' : `revisó ${points.size} puntos`
    }
    case 'photo_added':
      return `agregó una foto (${PHOTO_STAGE_LABELS[event.data.stage].toLowerCase()})`
    case 'photo_removed':
      return `borró una foto (${PHOTO_STAGE_LABELS[event.data.stage].toLowerCase()})`
    case 'note_added':
      return 'anotó un avance'
    case 'payment_created':
      return `registró ${event.data.kind === 'refund' ? 'una' : 'un'} ${paymentText(event.data)}`
    case 'payment_cancelled':
      return `canceló ${event.data.kind === 'refund' ? 'la' : 'el'} ${paymentText(event.data)}`
    case 'invoice_choice':
      return event.data.wants ? 'anotó que el cliente quiere factura' : 'anotó que el cliente no quiere factura'
    case 'sale_note_created':
      return `hizo la nota de venta ${formatSaleNoteNumber(event.data.number)}`
    case 'invoice_issued':
      return `hizo la factura ${formatInvoiceNumber(event.data.number)} por ${formatMoney(event.data.total)}`
    case 'invoice_cancelled':
      return `${INVOICE_CANCEL_TEXT[event.data.result]} ${formatInvoiceNumber(event.data.number)}`
    case 'document_emailed':
      return `mandó ${event.data.kind === 'invoice' ? `la factura ${formatInvoiceNumber(event.data.number)}` : `el complemento ${formatComplementNumber(event.data.number)}`} a ${event.data.to}`
    case 'complement_issued':
      return `hizo el complemento de pago ${formatComplementNumber(event.data.number)} por ${formatMoney(event.data.amount)} de la factura ${formatInvoiceNumber(event.data.invoiceNumber)}`
    case 'complement_cancelled':
      return `${COMPLEMENT_CANCEL_TEXT[event.data.result]} ${formatComplementNumber(event.data.number)}`
  }
}

function itemValueText(field: string, value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (field === 'unitPrice') return formatMoney(String(value))
  if (field === 'quantity') return formatQuantity(String(value))
  if (field === 'discountPercent') return `${formatQuantity(String(value))}%`
  if (field === 'kind') return ITEM_KIND_LABELS[value as ItemSnapshot['kind']] ?? String(value)
  if (field === 'laborMode') return LABOR_MODE_LABELS[value as LaborMode] ?? String(value)
  return String(value)
}

function ChangeList({
  changes,
  labels,
  valueText,
}: {
  changes: FieldChanges
  labels: Record<string, string>
  valueText: (field: string, value: unknown) => string
}) {
  return (
    <ul className="grid gap-0.5 text-muted-foreground">
      {Object.entries(changes).map(([field, { from, to }]) => (
        <li key={field} className="whitespace-pre-line">
          {labels[field] ?? field}: {valueText(field, from)} → {valueText(field, to)}
        </li>
      ))}
    </ul>
  )
}

function Details({ event }: { event: OrderEvent }) {
  switch (event.action) {
    case 'reception_updated':
      return <ChangeList changes={event.data.changes} labels={RECEPTION_FIELD_LABELS} valueText={receptionValueText} />
    case 'item_updated':
      return <ChangeList changes={event.data.changes} labels={ITEM_FIELD_LABELS} valueText={itemValueText} />
    case 'diagnosis_updated':
      return event.data.to ? <p className="whitespace-pre-line text-muted-foreground">{event.data.to}</p> : null
    case 'work_timer':
      return event.data.reason ? (
        <p className="text-muted-foreground">{[WORK_STOP_LABELS[event.data.reason], event.data.note].filter(Boolean).join(': ')}</p>
      ) : null
    case 'draft_removed':
      return event.data.reason ? <p className="whitespace-pre-line text-muted-foreground">{event.data.reason}</p> : null
    case 'inspection_updated':
      return (
        <p className="text-muted-foreground">
          {INSPECTION_LABELS[event.data.point] ?? event.data.point}:{' '}
          {event.data.to ? INSPECTION_RESULT_LABELS[event.data.to].toLowerCase() : 'sin revisar'}
          {event.data.note ? `, ${event.data.note}` : ''}
        </p>
      )
    case 'part_tracking':
      return event.data.note ? <p className="whitespace-pre-line text-muted-foreground">{event.data.note}</p> : null
    case 'note_added':
      return <p className="whitespace-pre-line text-muted-foreground">{event.data.text}</p>
    case 'payment_cancelled':
      return <p className="whitespace-pre-line text-muted-foreground">Motivo: {event.data.reason}</p>
    case 'invoice_cancelled':
    case 'complement_cancelled':
      return event.data.result === 'rejected' ? null : <p className="text-muted-foreground">Motivo: {CANCEL_MOTIVE_LABELS[event.data.motive]}</p>
    case 'status_changed': {
      const { reason, stock, creditBalance } = event.data
      const lines = (title: string, items: StockLineSnapshot[]) =>
        items.length ? (
          <p className="text-muted-foreground">
            {title}: {items.map((i) => `${i.description} × ${formatQuantity(i.quantity)}`).join(', ')}
          </p>
        ) : null
      return (
        <>
          {reason ? (
            <p className="whitespace-pre-line text-muted-foreground">
              {event.data.to === 'cancelled' || CLOSED_ORDER_STATUSES.includes(event.data.from) ? 'Motivo' : 'Nota'}: {reason}
            </p>
          ) : null}
          {creditBalance ? (
            <p className="text-muted-foreground">Entregada a crédito: quedó a deber {formatMoney(creditBalance)}</p>
          ) : null}
          {stock ? lines('Salieron del almacén', stock.out) : null}
          {stock ? lines('Regresaron al almacén', stock.returned) : null}
        </>
      )
    }
    default:
      return null
  }
}

import {
  CLOSED_ORDER_STATUSES,
  CUSTOMER_PAYMENT_KIND_LABELS,
  type DiscountSnapshot,
  type FieldChanges,
  formatMoney,
  formatQuantity,
  ITEM_FIELD_LABELS,
  ITEM_KIND_LABELS,
  type ItemSnapshot,
  LABOR_MODE_LABELS,
  PAYMENT_METHOD_LABELS,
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
    <p className="text-sm text-muted-foreground">Sin movimientos registrados.</p>
  ) : (
    <ol aria-label="Historial" className="grid gap-4">
      {[...data].reverse().map((event) => (
        <li key={event.id} className="grid gap-1 border-l-2 pl-4 text-sm">
          <p>
            <span className="font-medium">{event.actor.name}</span> {summary(event)}
          </p>
          <Details event={event} />
          <time className="text-xs text-muted-foreground" dateTime={event.at.toISOString()}>
            {formatDateTime(event.at)}
          </time>
        </li>
      ))}
    </ol>
  )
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
  `${CUSTOMER_PAYMENT_KIND_LABELS[p.kind].toLowerCase()} de ${formatMoney(p.amount)} (${PAYMENT_METHOD_LABELS[p.method].toLowerCase()})`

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

/** Frase de lo que pasó, después del nombre de quien lo hizo. */
function summary(event: OrderEvent): string {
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
      return `agregó ${ITEM_KIND_LABELS[event.data.item.kind].toLowerCase()}: ${itemText(event.data.item)}`
    case 'item_updated':
      return `modificó la partida «${event.data.item.description}»`
    case 'item_removed':
      return `quitó la partida: ${itemText(event.data.item)}`
    case 'discount_changed':
      return `cambió el descuento global de ${discountText(event.data.from)} a ${discountText(event.data.to)}`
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
    case 'note_added':
      return 'anotó un avance'
    case 'payment_created':
      return `registró ${event.data.kind === 'refund' ? 'una' : 'un'} ${paymentText(event.data)}`
    case 'payment_cancelled':
      return `canceló ${event.data.kind === 'refund' ? 'la' : 'el'} ${paymentText(event.data)}`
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
    case 'part_tracking':
      return event.data.note ? <p className="whitespace-pre-line text-muted-foreground">{event.data.note}</p> : null
    case 'note_added':
      return <p className="whitespace-pre-line text-muted-foreground">{event.data.text}</p>
    case 'payment_cancelled':
      return <p className="whitespace-pre-line text-muted-foreground">Motivo: {event.data.reason}</p>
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
            <p className="text-muted-foreground">Entregada a crédito con saldo pendiente de {formatMoney(creditBalance)}</p>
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

import { formatMoney, fromHundredths, type Order, ORDER_FLOW, toHundredths } from '@erp/shared'

/** El cliente ya autorizó: antes de eso el total es una cotización, no una deuda. */
const isAuthorized = (status: Order['status']) =>
  ORDER_FLOW.indexOf(status as (typeof ORDER_FLOW)[number]) >= ORDER_FLOW.indexOf('approved')

export type OrderMoney = {
  kind: 'unquoted' | 'quoted' | 'owed' | 'paid' | 'credit' | 'zero'
  label: string
  /** El importe que va con la etiqueta. */
  amount: string
  /** Color del texto; vacío = normal. */
  tone: string
  /** Lo que ha dado el cliente, ya sin devoluciones; null si nada. */
  collected: string | null
}

/**
 * Qué decir del dinero de una orden. Es la única regla: la usan el listado,
 * Inicio y el encabezado de la orden.
 */
export function orderMoney({ status, total, balance }: Pick<Order, 'status' | 'total' | 'balance'>): OrderMoney {
  const cancelled = status === 'cancelled'
  const owed = toHundredths(balance)
  const received = (cancelled ? 0 : toHundredths(total)) - owed
  const collected = received > 0 ? fromHundredths(received) : null
  const money = (kind: OrderMoney['kind'], label: string, tone: string, amount = total): OrderMoney => ({ kind, label, amount, tone, collected })

  if (owed < 0 && (cancelled || isAuthorized(status))) {
    return money('credit', cancelled ? 'Falta devolver al cliente' : 'A favor del cliente', 'text-destructive', fromHundredths(-owed))
  }
  if (cancelled || !isAuthorized(status)) {
    return toHundredths(total)
      ? money('quoted', 'Cotizado', cancelled ? 'text-muted-foreground' : '')
      : money('unquoted', 'Sin cotizar', 'text-muted-foreground')
  }
  if (owed > 0) return money('owed', 'Debe', 'text-destructive', balance)
  return toHundredths(total) ? money('paid', 'Pagada', 'text-success') : money('zero', 'Total', '')
}

/** Lo que explica al importe: el total cuando ya dio algo, o el anticipo. */
export function orderMoneyNote(order: Pick<Order, 'status' | 'total' | 'balance'>): string | null {
  const { kind, collected } = orderMoney(order)
  if (!collected || order.status === 'cancelled') return null
  if (kind === 'owed') return `Total ${formatMoney(order.total)}`
  return kind === 'quoted' || kind === 'unquoted' ? `Anticipo ${formatMoney(collected)}` : null
}

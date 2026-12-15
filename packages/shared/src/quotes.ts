import { z } from 'zod'
import { decimalSchema, fromHundredths, moneySchema, percentSchema, toHundredths } from './money.ts'

/*
 * Partidas y cotización de la orden de servicio.
 * Los precios se capturan SIN IVA; el IVA se suma al final.
 */

export const IVA_RATE_PERCENT = 16

export const ITEM_KINDS = ['part', 'labor'] as const
export const itemKindSchema = z.enum(ITEM_KINDS)
export type ItemKind = z.infer<typeof itemKindSchema>
export const ITEM_KIND_LABELS: Record<ItemKind, string> = { part: 'Refacción', labor: 'Mano de obra' }

/** Mano de obra a precio fijo por trabajo, o por horas × tarifa. */
export const LABOR_MODES = ['fixed', 'hourly'] as const
export const laborModeSchema = z.enum(LABOR_MODES)
export type LaborMode = z.infer<typeof laborModeSchema>
export const LABOR_MODE_LABELS: Record<LaborMode, string> = { fixed: 'Precio fijo', hourly: 'Por horas' }

const quantitySchema = decimalSchema({
  required: 'Escribe la cantidad',
  invalid: 'Cantidad inválida',
  max: 99_999,
  allowZero: false,
})

/**
 * Partida. `quantity` son piezas (refacción), veces (mano de obra fija) u horas
 * (mano de obra por horas); `unitPrice` es el precio por pieza, por trabajo o la
 * tarifa por hora. Se guarda el precio del momento: cambiar tarifas no altera la orden.
 */
export const orderItemInputSchema = z
  .object({
    kind: itemKindSchema,
    laborMode: laborModeSchema.nullable(),
    /** Refacción del catálogo: obligatoria en partidas de refacción. */
    partId: z.uuid('Refacción inválida').nullable().default(null),
    /** Servicio del catálogo, opcional en mano de obra. */
    serviceId: z.uuid('Servicio inválido').nullable().default(null),
    description: z.string().trim().min(1, 'Escribe la descripción').max(300, 'Máximo 300 caracteres'),
    quantity: quantitySchema,
    unitPrice: moneySchema('Escribe el precio'),
    discountPercent: percentSchema,
  })
  .transform((item, ctx) => {
    if (item.kind === 'part') {
      if (!item.partId) {
        ctx.addIssue({ code: 'custom', path: ['partId'], message: 'Elige la refacción del catálogo' })
        return z.NEVER
      }
      return { ...item, laborMode: null, serviceId: null }
    }
    if (!item.laborMode) {
      ctx.addIssue({ code: 'custom', path: ['laborMode'], message: 'Elige precio fijo o por horas' })
      return z.NEVER
    }
    return { ...item, partId: null }
  })
export type OrderItemFormValues = z.input<typeof orderItemInputSchema>
export type OrderItemInput = z.output<typeof orderItemInputSchema>

export const orderItemSchema = z.object({
  id: z.uuid(),
  kind: itemKindSchema,
  laborMode: laborModeSchema.nullable(),
  /** null en partidas de texto libre (anteriores al catálogo). */
  partId: z.uuid().nullable(),
  serviceId: z.uuid().nullable(),
  description: z.string(),
  quantity: z.string(),
  unitPrice: z.string(),
  discountPercent: z.string(),
  /** Cantidad × precio, antes del descuento de la partida. */
  amount: z.string(),
  /** Importe después del descuento de la partida. */
  netAmount: z.string(),
})
export type OrderItem = z.infer<typeof orderItemSchema>

/** Descuento global sobre el subtotal (después de los descuentos por partida). */
export const DISCOUNT_TYPES = ['percent', 'amount'] as const
export const discountTypeSchema = z.enum(DISCOUNT_TYPES)
export type DiscountType = z.infer<typeof discountTypeSchema>

export const orderDiscountSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('percent'), value: percentSchema }),
  z.object({ type: z.literal('amount'), value: moneySchema('Escribe el monto') }),
])
export type OrderDiscountFormValues = z.input<typeof orderDiscountSchema>
export type OrderDiscountInput = z.output<typeof orderDiscountSchema>

export const quoteTotalsSchema = z.object({
  /** Suma de cantidad × precio. */
  subtotal: z.string(),
  /** Suma de los descuentos por partida. */
  itemDiscounts: z.string(),
  /** Descuento global ya convertido a pesos. */
  orderDiscount: z.string(),
  /** Base del IVA. */
  taxableAmount: z.string(),
  tax: z.string(),
  total: z.string(),
})
export type QuoteTotals = z.infer<typeof quoteTotalsSchema>

export const quoteSchema = z.object({
  items: orderItemSchema.array(),
  discount: orderDiscountSchema,
  totals: quoteTotalsSchema,
})
export type Quote = z.infer<typeof quoteSchema>

/** Porcentaje (centésimas de %) aplicado a un importe (centésimas), redondeado al centavo. */
const applyPercent = (amount: number, percentHundredths: number) => Math.round((amount * percentHundredths) / 10_000)

/** Importes de una partida, en texto decimal. */
export function itemAmounts(item: Pick<OrderItemInput, 'quantity' | 'unitPrice' | 'discountPercent'>) {
  const amount = Math.round((toHundredths(item.quantity) * toHundredths(item.unitPrice)) / 100)
  const discount = applyPercent(amount, toHundredths(item.discountPercent))
  return { amount: fromHundredths(amount), netAmount: fromHundredths(amount - discount) }
}

/**
 * Totales de la cotización: subtotal − descuentos por partida − descuento global
 * = base; IVA 16% sobre la base. El descuento global en monto no pasa de la base.
 */
export function computeTotals(
  items: Pick<OrderItemInput, 'quantity' | 'unitPrice' | 'discountPercent'>[],
  discount: OrderDiscountInput,
): QuoteTotals {
  let subtotal = 0
  let afterItems = 0
  for (const item of items) {
    const { amount, netAmount } = itemAmounts(item)
    subtotal += toHundredths(amount)
    afterItems += toHundredths(netAmount)
  }
  const orderDiscount =
    discount.type === 'percent'
      ? applyPercent(afterItems, toHundredths(discount.value))
      : discount.type === 'amount'
        ? Math.min(toHundredths(discount.value), afterItems)
        : 0
  const taxable = afterItems - orderDiscount
  const tax = applyPercent(taxable, IVA_RATE_PERCENT * 100)
  return {
    subtotal: fromHundredths(subtotal),
    itemDiscounts: fromHundredths(subtotal - afterItems),
    orderDiscount: fromHundredths(orderDiscount),
    taxableAmount: fromHundredths(taxable),
    tax: fromHundredths(tax),
    total: fromHundredths(taxable + tax),
  }
}

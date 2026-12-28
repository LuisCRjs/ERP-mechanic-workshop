import { z } from 'zod'

/*
 * Dinero y cantidades. En la API y en Postgres (`numeric`) viajan como texto
 * decimal con 2 decimales ("1234.50"); para calcular se pasan a centésimas
 * enteras. Nunca se usa `float` para dinero.
 */

/** "1234.5" → 123450 (centésimas). Acepta solo texto decimal con hasta 2 decimales. */
export function toHundredths(value: string): number {
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!m) throw new Error(`Decimal inválido: ${value}`)
  const n = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'))
  return m[1] ? -n : n
}

/** 123450 → "1234.50" */
export function fromHundredths(n: number): string {
  const sign = n < 0 ? '-' : ''
  const abs = Math.abs(Math.round(n))
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

const pow10 = (scale: number) => 10n ** BigInt(scale)

/** Texto decimal → entero escalado: toScaled("4.5", 3) = 4500n. Hasta `scale` decimales. */
export function toScaled(value: string, scale: number): bigint {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(value.trim())
  if (!m || (m[3]?.length ?? 0) > scale) throw new Error(`Decimal inválido: ${value}`)
  const n = BigInt(m[2]!) * pow10(scale) + BigInt((m[3] ?? '').padEnd(scale, '0') || '0')
  return m[1] ? -n : n
}

/** Entero escalado → texto decimal: fromScaled(4500n, 3) = "4.500". */
export function fromScaled(n: bigint, scale: number): string {
  const sign = n < 0n ? '-' : ''
  const abs = n < 0n ? -n : n
  if (scale === 0) return `${sign}${abs}`
  const p = pow10(scale)
  return `${sign}${abs / p}.${String(abs % p).padStart(scale, '0')}`
}

/** Divide redondeando a la mitad hacia arriba (lejos de cero). */
const divRound = (n: bigint, d: bigint) => (n < 0n ? -((-n + d / 2n) / d) : (n + d / 2n) / d)

/**
 * Decimal con hasta `scale` decimales (2 por omisión), normalizado ("1234.50").
 * Acepta texto de formulario ("$1,234.5") o número (idempotente con lo que ya
 * validó el front).
 */
export function decimalSchema({
  required,
  invalid,
  min = 0,
  max,
  allowZero = true,
  scale = 2,
}: {
  required: string
  invalid: string
  min?: number
  max: number
  allowZero?: boolean
  scale?: number
}) {
  const pattern = new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`)
  const p = 10 ** scale
  return z
    .union([z.string(), z.number()])
    .transform((v, ctx) => {
      const text = typeof v === 'number' ? String(v) : v.replace(/[\s$,]/g, '')
      if (text === '') {
        ctx.addIssue({ code: 'custom', message: required })
        return z.NEVER
      }
      if (!pattern.test(text)) {
        ctx.addIssue({ code: 'custom', message: invalid })
        return z.NEVER
      }
      const n = toScaled(text, scale)
      if (n < BigInt(Math.round(min * p)) || n > BigInt(Math.round(max * p)) || (!allowZero && n === 0n)) {
        ctx.addIssue({ code: 'custom', message: invalid })
        return z.NEVER
      }
      return fromScaled(n, scale)
    })
}

/** Importe en pesos, de 0 a 10 millones. */
export const moneySchema = (required = 'Escribe un importe') =>
  decimalSchema({ required, invalid: 'Importe inválido', max: 10_000_000 })

/**
 * Lo que alguien va escribiendo, en centésimas, para sumar mientras captura. Lee
 * igual que el esquema ("$1,000" son mil pesos); lo vacío o inválido cuenta 0.
 */
export function hundredthsOf(value: unknown): number {
  const parsed = moneySchema().safeParse(value)
  return parsed.success ? toHundredths(parsed.data) : 0
}

/** Porcentaje de 0 a 100. Vacío cuenta como 0. */
export const percentSchema = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === 'string' && v.trim() === '' ? '0' : v))
  .pipe(decimalSchema({ required: 'Escribe un porcentaje', invalid: 'Porcentaje inválido (0 a 100)', max: 100 }))

const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const quantity = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 })
const cost = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 4 })

/** "1234.50" → "$1,234.50" */
export const formatMoney = (value: string) => currency.format(toHundredths(value) / 100)
/** "2.00" → "2", "1.50" → "1.5", "4.500" → "4.5" (hasta 3 decimales). */
export const formatQuantity = (value: string) => quantity.format(Number(toScaled(value, 3)) / 1000)
/** Costo con hasta 4 decimales: "86.2069" → "$86.2069", "100.0000" → "$100.00". */
export const formatCost = (value: string) => cost.format(Number(toScaled(value, 4)) / 10_000)

/** Cantidad de inventario: hasta 3 decimales (4.5 L, 0.250 kg), mayor que cero. */
export const stockQuantitySchema = (required = 'Escribe la cantidad') =>
  decimalSchema({ required, invalid: 'Cantidad inválida', max: 99_999_999, allowZero: false, scale: 3 })

/** Costo por unidad, sin IVA: hasta 4 decimales (sale de dividir el total de la factura). */
export const costSchema = (required = 'Escribe el costo') =>
  decimalSchema({ required, invalid: 'Costo inválido', max: 10_000_000, scale: 4 })

/** Margen de utilidad en %, de 0 a 10,000. */
export const marginSchema = (required = 'Escribe el margen') =>
  decimalSchema({ required, invalid: 'Margen inválido (0 a 10,000%)', max: 10_000 })

/** Precio de venta = costo × (1 + margen %), redondeado al centavo. */
export function priceFromCost(unitCost: string, marginPercent: string): string {
  const scaled8 = toScaled(unitCost, 4) * (10_000n + toScaled(marginPercent, 2))
  return fromScaled(divRound(scaled8, 1_000_000n), 2)
}

/** Importe = cantidad (3 decimales) × costo (4 decimales), redondeado al centavo. */
export function costAmount(quantity: string, unitCost: string): string {
  return fromScaled(divRound(toScaled(quantity, 3) * toScaled(unitCost, 4), 100_000n), 2)
}

/** Costo por unidad sin IVA a partir de uno con IVA: 116 → "100.0000". */
export function removeVat(unitCostWithVat: string, vatPercent: number): string {
  const n = toScaled(unitCostWithVat, 4) * 100n
  return fromScaled(divRound(n, BigInt(100 + vatPercent)), 4)
}

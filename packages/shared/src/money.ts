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

/**
 * Decimal con hasta 2 decimales, normalizado a "1234.50". Acepta texto de
 * formulario ("$1,234.5") o número (idempotente con lo que ya validó el front).
 */
export function decimalSchema({
  required,
  invalid,
  min = 0,
  max,
  allowZero = true,
}: {
  required: string
  invalid: string
  min?: number
  max: number
  allowZero?: boolean
}) {
  return z
    .union([z.string(), z.number()])
    .transform((v, ctx) => {
      const text = typeof v === 'number' ? String(v) : v.replace(/[\s$,]/g, '')
      if (text === '') {
        ctx.addIssue({ code: 'custom', message: required })
        return z.NEVER
      }
      if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        ctx.addIssue({ code: 'custom', message: invalid })
        return z.NEVER
      }
      const n = toHundredths(text)
      if (n < min * 100 || n > max * 100 || (!allowZero && n === 0)) {
        ctx.addIssue({ code: 'custom', message: invalid })
        return z.NEVER
      }
      return fromHundredths(n)
    })
}

/** Importe en pesos, de 0 a 10 millones. */
export const moneySchema = (required = 'Escribe un importe') =>
  decimalSchema({ required, invalid: 'Importe inválido', max: 10_000_000 })

/** Porcentaje de 0 a 100. Vacío cuenta como 0. */
export const percentSchema = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === 'string' && v.trim() === '' ? '0' : v))
  .pipe(decimalSchema({ required: 'Escribe un porcentaje', invalid: 'Porcentaje inválido (0 a 100)', max: 100 }))

const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const quantity = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

/** "1234.50" → "$1,234.50" */
export const formatMoney = (value: string) => currency.format(toHundredths(value) / 100)
/** "2.00" → "2", "1.50" → "1.5" */
export const formatQuantity = (value: string) => quantity.format(toHundredths(value) / 100)

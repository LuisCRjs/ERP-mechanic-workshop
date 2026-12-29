const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const integer = new Intl.NumberFormat('es-MX')

/** "15 dic 2026, 10:41" */
export const formatDateTime = (d: Date) => dateTime.format(d)
const shortDateTime = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** "15 dic, 10:41 a.m."; de otro año, con el año. */
export const formatShortDateTime = (d: Date, now = new Date()) =>
  d.getFullYear() === now.getFullYear() ? shortDateTime.format(d) : dateTime.format(d)
/** "85,300 km" */
export const formatMileage = (km: number) => `${integer.format(km)} km`

/** Cuánto lleva esperando: "menos de 1 min", "12 min", "3 h", "2 días". */
export function waitingText(since: Date, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - since.getTime()) / 60_000)
  if (minutes < 1) return 'menos de 1 min'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? '1 día' : `${days} días`
}

const promised = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
/** "2026-12-29" → "mar 29 dic" */
export function formatPromised(isoDate: string): string {
  const parts = promised.formatToParts(new Date(`${isoDate}T00:00:00Z`))
  return parts.filter((p) => p.type !== 'literal').map((p) => p.value).join(' ')
}

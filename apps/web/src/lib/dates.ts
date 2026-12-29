/** Fecha de hoy en la zona del navegador (AAAA-MM-DD). */
export const today = () => new Date().toLocaleDateString('en-CA')

/** Días de una fecha a otra (AAAA-MM-DD); negativo si la segunda es anterior. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/** "Venció hace 4 días", "Vence hoy", "Vence en 8 días". */
export function dueText(dueOn: string, now = today()): string {
  const days = daysBetween(now, dueOn)
  if (days < 0) return days === -1 ? 'Venció ayer' : `Venció hace ${-days} días`
  if (days === 0) return 'Vence hoy'
  return days === 1 ? 'Vence mañana' : `Vence en ${days} días`
}

/** Mes actual en el taller: "2026-12". */
export const currentMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date()).slice(0, 7)

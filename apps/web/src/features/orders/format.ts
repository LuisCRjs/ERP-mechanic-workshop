const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const integer = new Intl.NumberFormat('es-MX')

/** "15 dic 2026, 10:41" */
export const formatDateTime = (d: Date) => dateTime.format(d)
/** "85,300 km" */
export const formatMileage = (km: number) => `${integer.format(km)} km`

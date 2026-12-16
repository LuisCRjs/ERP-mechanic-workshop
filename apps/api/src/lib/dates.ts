/** Fecha de hoy (AAAA-MM-DD) en México: vencimientos y cobros se cuentan por día del taller. */
export const mexicoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())

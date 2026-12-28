const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' })

/** Día (AAAA-MM-DD) en México de un momento dado. */
export const mexicoDay = (date: Date) => day.format(date)

/** Fecha de hoy (AAAA-MM-DD) en México: vencimientos y cobros se cuentan por día del taller. */
export const mexicoToday = () => mexicoDay(new Date())

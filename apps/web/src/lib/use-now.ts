import { useEffect, useState } from 'react'

/** La hora actual, actualizada cada medio minuto, para tiempos que corren en pantalla. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

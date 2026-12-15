import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { toast } from 'sonner'
import { readApiError } from '@/lib/api'

/** Muestra los errores de la API: en su campo si los trae (rutas con puntos), si no en un aviso. */
export function showServerErrors<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>) {
  const { message, fields } = readApiError(err)
  if (!fields || Object.keys(fields).length === 0) {
    toast.error(message)
    return
  }
  for (const [field, msgs] of Object.entries(fields)) {
    setError(field as Path<T>, { message: msgs[0] }, { shouldFocus: true })
  }
}

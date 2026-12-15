import { apiErrorSchema } from '@erp/shared'
import axios, { isAxiosError } from 'axios'

/** Cliente HTTP único. Mismo origen: Vite (dev) o Caddy (prod) enrutan /api a Hono. */
export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
})

/** Extrae el código HTTP, el mensaje y los errores por campo de una respuesta de error de la API. */
export function readApiError(err: unknown): { message: string; status?: number; fields?: Record<string, string[]> } {
  if (isAxiosError(err)) {
    if (!err.response) return { message: 'No hay conexión con el servidor' }
    const { status, data } = err.response
    const parsed = apiErrorSchema.safeParse(data)
    if (parsed.success) return { message: parsed.data.error, status, fields: parsed.data.fields }
  }
  return { message: 'Ocurrió un error inesperado' }
}

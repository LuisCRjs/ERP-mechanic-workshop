import { apiErrorSchema } from '@erp/shared'
import axios, { isAxiosError } from 'axios'

/** Cliente HTTP único. Mismo origen: Vite (dev) o Caddy (prod) enrutan /api a Hono. */
export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
})

/** Extrae el mensaje y los errores por campo de una respuesta de error de la API. */
export function readApiError(err: unknown): { message: string; fields?: Record<string, string[]> } {
  if (isAxiosError(err)) {
    if (!err.response) return { message: 'No hay conexión con el servidor' }
    const parsed = apiErrorSchema.safeParse(err.response.data)
    if (parsed.success) return { message: parsed.data.error, fields: parsed.data.fields }
  }
  return { message: 'Ocurrió un error inesperado' }
}

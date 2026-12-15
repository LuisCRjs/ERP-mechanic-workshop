import { apiErrorSchema } from '@erp/shared'
import axios, { isAxiosError } from 'axios'

/** Cliente HTTP único. Mismo origen: Vite (dev) o Caddy (prod) enrutan /api a Hono. */
export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
})

/** Extrae el mensaje y los errores por campo de una respuesta de error de la API. */
export function leerErrorApi(err: unknown): { mensaje: string; campos?: Record<string, string[]> } {
  if (isAxiosError(err)) {
    if (!err.response) return { mensaje: 'No hay conexión con el servidor' }
    const parsed = apiErrorSchema.safeParse(err.response.data)
    if (parsed.success) return { mensaje: parsed.data.error, campos: parsed.data.campos }
  }
  return { mensaje: 'Ocurrió un error inesperado' }
}

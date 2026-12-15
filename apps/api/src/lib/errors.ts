import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Error esperado de negocio: se responde tal cual al cliente (con errores por campo si los hay). */
export class BusinessError extends Error {
  readonly status: ContentfulStatusCode
  readonly fields?: Record<string, string[]>
  constructor(status: ContentfulStatusCode, message: string, fields?: Record<string, string[]>) {
    super(message)
    this.name = 'BusinessError'
    this.status = status
    this.fields = fields
  }
}

export const notFound = (que: string) => new BusinessError(404, `${que} no encontrado`)

/**
 * Si el error es una violación de índice único de Postgres, devuelve el nombre
 * de la restricción. Drizzle envuelve el error del driver en `cause`.
 */
export function uniqueViolation(err: unknown): string | null {
  for (let e: unknown = err; e && typeof e === 'object'; e = (e as { cause?: unknown }).cause) {
    const { code, constraint_name } = e as { code?: string; constraint_name?: string }
    if (code === '23505') return constraint_name ?? ''
  }
  return null
}

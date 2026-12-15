import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Error esperado de negocio: se responde tal cual al cliente. */
export class BusinessError extends Error {
  readonly status: ContentfulStatusCode
  constructor(status: ContentfulStatusCode, message: string) {
    super(message)
    this.name = 'BusinessError'
    this.status = status
  }
}

export const notFound = (que: string) => new BusinessError(404, `${que} no encontrado`)

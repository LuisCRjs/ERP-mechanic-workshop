import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Error esperado de negocio: se responde tal cual al cliente. */
export class ErrorDeNegocio extends Error {
  readonly status: ContentfulStatusCode
  constructor(status: ContentfulStatusCode, mensaje: string) {
    super(mensaje)
    this.name = 'ErrorDeNegocio'
    this.status = status
  }
}

export const noEncontrado = (que: string) => new ErrorDeNegocio(404, `${que} no encontrado`)

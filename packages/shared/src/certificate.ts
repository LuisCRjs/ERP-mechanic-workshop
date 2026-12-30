import { z } from 'zod'

/*
 * Certificado de Sello Digital (CSD) del taller: con él se firman las facturas.
 * Se manda al proveedor que timbra; aquí no se guardan ni los archivos ni la contraseña.
 */

/** Un .cer o .key del SAT pesa menos de 3 KB. */
export const CSD_FILE_MAX_BYTES = 20 * 1024

export const csdSchema = z.object({
  rfc: z.string().nullable(),
  serialNumber: z.string().nullable(),
  expiresAt: z.coerce.date().nullable(),
})
export type Csd = z.infer<typeof csdSchema>

export const csdStatusSchema = z.object({
  /** Ya está conectado quien timbra. */
  ready: z.boolean(),
  /** Con la clave de prueba se consulta, pero no se puede subir. */
  canUpload: z.boolean(),
  /** El que está cargado; null si no hay. */
  certificate: csdSchema.nullable(),
})
export type CsdStatus = z.infer<typeof csdStatusSchema>

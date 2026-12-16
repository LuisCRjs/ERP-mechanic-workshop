import { z } from 'zod'

/**
 * Campo opcional: acepta texto o null. '' (o solo espacios) se guarda como null.
 * Aceptar null hace el esquema idempotente: el front valida y manda el resultado
 * ya normalizado, y la API lo vuelve a validar con el mismo esquema.
 */
export const optional = (valor: z.ZodType<string, string>) =>
  z
    .string()
    .nullable()
    .transform((v) => (v ?? '').trim())
    .pipe(valor)
    .transform((v) => v || null)

export const optionalText = (max: number) => optional(z.string().max(max, `Máximo ${max} caracteres`))

/** Booleano en la URL o el query string: `true`/`false` (texto o ya convertido). Inválido = sin filtro. */
export const queryBool = z
  .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
  .optional()
  .catch(undefined)

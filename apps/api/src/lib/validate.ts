import { validator } from 'hono/validator'
import type { z } from 'zod'

/**
 * Errores de Zod agrupados por campo. Los campos anidados usan su ruta con
 * puntos (`vehicle.data.plates`), igual que los nombres de React Hook Form.
 */
export function fieldErrors(error: z.ZodError) {
  const fields: Record<string, string[]> = {}
  let formError: string | undefined
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.')
    if (!key) formError ??= issue.message
    else (fields[key] ??= []).push(issue.message)
  }
  return { formError, fields }
}

/** Valida json/param/query con un esquema Zod de `@erp/shared`; responde 400 con errores por campo. */
export function validate<T extends z.ZodType, K extends 'json' | 'param' | 'query'>(target: K, schema: T) {
  return validator(target, (value, c) => {
    const result = schema.safeParse(value)
    if (!result.success) {
      const { formError, fields } = fieldErrors(result.error)
      return c.json({ error: formError ?? 'Datos inválidos', fields }, 400)
    }
    return result.data as z.output<T>
  })
}

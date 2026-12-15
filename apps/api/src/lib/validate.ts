import { validator } from 'hono/validator'
import { z } from 'zod'

/** Valida json/param/query con un esquema Zod de `@erp/shared`; responde 400 con errores por campo. */
export function validate<T extends z.ZodType, K extends 'json' | 'param' | 'query'>(target: K, schema: T) {
  return validator(target, (value, c) => {
    const result = schema.safeParse(value)
    if (!result.success) {
      const { formErrors, fieldErrors } = z.flattenError(result.error)
      return c.json(
        { error: formErrors[0] ?? 'Datos inválidos', fields: fieldErrors as Record<string, string[]> },
        400,
      )
    }
    return result.data as z.output<T>
  })
}

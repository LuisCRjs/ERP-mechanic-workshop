import { type FieldErrors, get } from 'react-hook-form'

/**
 * Ayuda para grupos de campos reutilizables (cliente, vehículo) que pueden vivir
 * en la raíz del formulario o anidados (`vehicle.data.owner.data.name`).
 */
export function formPath(prefix: string, errors: FieldErrors) {
  const idBase = prefix.replace(/\./g, '-')
  return {
    /** Nombre del campo para `register`. */
    name: (field: string) => `${prefix}${field}`,
    /** Id único en la página (las etiquetas apuntan a él). */
    id: (field: string) => `${idBase}${field}`,
    error: (field: string) => (get(errors, `${prefix}${field}`) as { message?: string } | undefined)?.message,
  }
}

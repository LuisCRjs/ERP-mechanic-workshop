import { z } from 'zod'

/**
 * Campo opcional: acepta texto o null. '' (o solo espacios) se guarda como null.
 * Aceptar null hace el esquema idempotente: el front valida y manda el resultado
 * ya normalizado, y la API lo vuelve a validar con el mismo esquema.
 */
const opcional = (valor: z.ZodType<string, string>) =>
  z
    .string()
    .nullable()
    .transform((v) => (v ?? '').trim())
    .pipe(valor)
    .transform((v) => v || null)

const textoOpcional = (max: number) => opcional(z.string().max(max, `Máximo ${max} caracteres`))

/**
 * Teléfono: se aceptan espacios, guiones, puntos y paréntesis, y se guardan
 * solo los dígitos (con `+` inicial si es internacional). 10 a 15 dígitos.
 */
export const telefonoSchema = z
  .string()
  .trim()
  .transform((v) => (v.startsWith('+') ? '+' : '') + v.replace(/\D/g, ''))
  .pipe(z.string().regex(/^\+?\d{10,15}$/, 'Teléfono inválido (10 dígitos)'))

/** RFC de persona física (13) o moral (12). Opcional; se guarda en mayúsculas. */
export const rfcSchema = opcional(
  z
    .string()
    .toUpperCase()
    .refine((v) => v === '' || /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/.test(v), 'RFC inválido'),
)

export const clienteInputSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  telefono: telefonoSchema,
  email: opcional(
    z
      .string()
      .toLowerCase()
      .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido'),
  ),
  rfc: rfcSchema,
  direccion: textoOpcional(300),
  notas: textoOpcional(1000),
})
/** Lo que llena el formulario (todo texto). */
export type ClienteFormulario = z.input<typeof clienteInputSchema>
/** Lo que recibe la API ya validado y normalizado. */
export type ClienteInput = z.output<typeof clienteInputSchema>

export const CLIENTES_POR_PAGINA = 20

export const buscarClientesSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).optional().catch(undefined),
})
export type BuscarClientesInput = z.infer<typeof buscarClientesSchema>

export const clienteSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  telefono: z.string(),
  email: z.string().nullable(),
  rfc: z.string().nullable(),
  direccion: z.string().nullable(),
  notas: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Cliente = z.infer<typeof clienteSchema>

export const paginaClientesSchema = z.object({
  items: clienteSchema.array(),
  total: z.number().int(),
  pagina: z.number().int(),
  porPagina: z.number().int(),
})
export type PaginaClientes = z.infer<typeof paginaClientesSchema>

/** Formatea un teléfono guardado (solo dígitos) para mostrarlo: 55 1234 5678. */
export function formatearTelefono(telefono: string) {
  const m = /^(\d{2})(\d{4})(\d{4})$/.exec(telefono)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : telefono
}

import { z } from 'zod'

/**
 * Campo opcional: acepta texto o null. '' (o solo espacios) se guarda como null.
 * Aceptar null hace el esquema idempotente: el front valida y manda el resultado
 * ya normalizado, y la API lo vuelve a validar con el mismo esquema.
 */
const optional = (valor: z.ZodType<string, string>) =>
  z
    .string()
    .nullable()
    .transform((v) => (v ?? '').trim())
    .pipe(valor)
    .transform((v) => v || null)

const optionalText = (max: number) => optional(z.string().max(max, `Máximo ${max} caracteres`))

/**
 * Teléfono: se aceptan espacios, guiones, puntos y paréntesis, y se guardan
 * solo los dígitos (con `+` inicial si es internacional). 10 a 15 dígitos.
 */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => (v.startsWith('+') ? '+' : '') + v.replace(/\D/g, ''))
  .pipe(z.string().regex(/^\+?\d{10,15}$/, 'Teléfono inválido (10 dígitos)'))

/** RFC de persona física (13) o moral (12). Opcional; se guarda en mayúsculas. */
export const rfcSchema = optional(
  z
    .string()
    .toUpperCase()
    .refine((v) => v === '' || /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/.test(v), 'RFC inválido'),
)

export const customerInputSchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  phone: phoneSchema,
  email: optional(
    z
      .string()
      .toLowerCase()
      .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido'),
  ),
  rfc: rfcSchema,
  address: optionalText(300),
  notes: optionalText(1000),
})
/** Lo que llena el formulario (todo texto). */
export type CustomerFormValues = z.input<typeof customerInputSchema>
/** Lo que recibe la API ya validado y normalizado. */
export type CustomerInput = z.output<typeof customerInputSchema>

export const CUSTOMERS_PER_PAGE = 20

export const searchCustomersSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
})
export type SearchCustomersInput = z.infer<typeof searchCustomersSchema>

export const customerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  rfc: z.string().nullable(),
  address: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Customer = z.infer<typeof customerSchema>

export const customerListSchema = z.object({
  items: customerSchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type CustomerList = z.infer<typeof customerListSchema>

/** Formatea un teléfono guardado (solo dígitos) para mostrarlo: 55 1234 5678. */
export function formatPhone(phone: string) {
  const m = /^(\d{2})(\d{4})(\d{4})$/.exec(phone)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : phone
}

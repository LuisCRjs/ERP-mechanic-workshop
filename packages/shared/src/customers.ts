import { z } from 'zod'
import { optional, optionalText } from './fields.ts'
import { cfdiUseSchema, optionalCfdiUse, optionalFiscalName, optionalPostalCode, optionalTaxRegime, taxRegimeSchema } from './tax.ts'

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

/** Correo opcional; se guarda en minúsculas. */
export const optionalEmail = optional(
  z
    .string()
    .toLowerCase()
    .refine((v) => v === '' || z.email().safeParse(v).success, 'Correo inválido'),
)

export const customerInputSchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  phone: phoneSchema,
  email: optionalEmail,
  rfc: rfcSchema,
  address: optionalText(300),
  notes: optionalText(1000),
  /** Lista de precios del cliente; null = la del taller. Si no viene, no se cambia. */
  priceListId: z.uuid('Lista inválida').nullable().optional(),
  /** Datos para facturarle, como están en su constancia. Si no vienen, no se cambian. */
  legalName: optionalFiscalName.optional(),
  taxRegime: optionalTaxRegime.optional(),
  postalCode: optionalPostalCode.optional(),
  cfdiUse: optionalCfdiUse.optional(),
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
  priceListId: z.uuid().nullable(),
  legalName: z.string().nullable(),
  taxRegime: taxRegimeSchema.nullable(),
  postalCode: z.string().nullable(),
  cfdiUse: cfdiUseSchema.nullable(),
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

/** Formatea un teléfono guardado (solo dígitos) para mostrarlo: 961 123 4567. */
export function formatPhone(phone: string) {
  const m = /^(\d{3})(\d{3})(\d{4})$/.exec(phone)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : phone
}

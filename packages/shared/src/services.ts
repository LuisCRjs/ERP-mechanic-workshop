import { z } from 'zod'
import { optional, optionalText } from './fields.ts'
import { satProductKeySchema, satUnitKeySchema } from './inventory.ts'
import { decimalSchema, moneySchema } from './money.ts'
import { laborModeSchema } from './quotes.ts'

/*
 * Catálogo de servicios (mano de obra). Precio único: fijo, o horas estándar ×
 * la tarifa del taller. Sin listas de precios.
 */

/** "S-0001" */
export const formatServiceCode = (n: number) => `S-${String(n).padStart(4, '0')}`

const hoursSchema = decimalSchema({
  required: 'Escribe las horas',
  invalid: 'Horas inválidas',
  max: 999,
  allowZero: false,
})

export const serviceInputSchema = z
  .object({
    /** Vacío = folio automático `S-0001`. */
    code: optional(z.string().toUpperCase().max(30, 'Máximo 30 caracteres')),
    name: z.string().trim().min(1, 'Escribe el nombre').max(200, 'Máximo 200 caracteres'),
    categoryId: z.uuid('Categoría inválida').nullable(),
    laborMode: laborModeSchema,
    price: z.union([moneySchema('Escribe el precio'), z.null()]),
    hours: z.union([hoursSchema, z.null()]),
    satProductKey: satProductKeySchema,
    satUnitKey: satUnitKeySchema,
    active: z.boolean().default(true),
    notes: optionalText(1000),
  })
  .transform((s, ctx) => {
    if (s.laborMode === 'fixed') {
      if (s.price === null) {
        ctx.addIssue({ code: 'custom', path: ['price'], message: 'Escribe el precio' })
        return z.NEVER
      }
      return { ...s, hours: null }
    }
    if (s.hours === null) {
      ctx.addIssue({ code: 'custom', path: ['hours'], message: 'Escribe las horas' })
      return z.NEVER
    }
    return { ...s, price: null }
  })
export type ServiceFormValues = z.input<typeof serviceInputSchema>
export type ServiceInput = z.output<typeof serviceInputSchema>

export const SERVICES_PER_PAGE = 20

export const searchServicesSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  categoryId: z.uuid().optional().catch(undefined),
  /** Por omisión solo activos; `false` = solo inactivos. */
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional()
    .catch(undefined),
})
export type SearchServicesInput = z.infer<typeof searchServicesSchema>

export const serviceSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  category: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  laborMode: laborModeSchema,
  /** Precio fijo sin IVA; null si es por horas o si el usuario no ve precios. */
  price: z.string().nullable(),
  hours: z.string().nullable(),
  satProductKey: z.string().nullable(),
  satUnitKey: z.string().nullable(),
  active: z.boolean(),
  notes: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Service = z.infer<typeof serviceSchema>

export const serviceListSchema = z.object({
  items: serviceSchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type ServiceList = z.infer<typeof serviceListSchema>

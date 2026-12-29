import { z } from 'zod'
import { optionalEmail, phoneSchema, rfcSchema } from './customers.ts'
import { optional, optionalText } from './fields.ts'
import { moneySchema } from './money.ts'
import { optionalFiscalName, optionalPostalCode, optionalTaxRegime, taxRegimeSchema } from './tax.ts'

/** Datos del taller que salen en la cotización, y valores por defecto de las órdenes. */
export const workshopSettingsSchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  address: optionalText(300),
  phone: optional(z.string().pipe(z.union([z.literal(''), phoneSchema]))),
  /** A donde contestan los clientes los correos que manda el taller. Si no viene, no se cambia. */
  email: optionalEmail.optional(),
  rfc: rfcSchema,
  /** Datos fiscales del taller, como en su constancia. Si no vienen, no se cambian. */
  legalName: optionalFiscalName.optional(),
  taxRegime: optionalTaxRegime.optional(),
  postalCode: optionalPostalCode.optional(),
  /** Tarifa por hora de mano de obra, sin IVA. Se propone al capturar partidas por horas. */
  laborRate: moneySchema('Escribe la tarifa por hora'),
  quoteValidityDays: z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === 'string' ? (v.trim() === '' ? Number.NaN : Number(v)) : v))
    .pipe(
      z
        .number({ error: 'Escribe los días de vigencia' })
        .int('Días inválidos')
        .min(1, 'Mínimo 1 día')
        .max(365, 'Máximo 365 días'),
    ),
  /** Condiciones que van al pie de la cotización. */
  quoteTerms: optionalText(2000),
})
export type WorkshopSettingsFormValues = z.input<typeof workshopSettingsSchema>
export type WorkshopSettingsInput = z.output<typeof workshopSettingsSchema>

export const workshopSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  rfc: z.string().nullable(),
  legalName: z.string().nullable(),
  taxRegime: taxRegimeSchema.nullable(),
  postalCode: z.string().nullable(),
  laborRate: z.string(),
  quoteValidityDays: z.number().int(),
  quoteTerms: z.string().nullable(),
  /** Si hay logo, su fecha sirve para que el navegador no muestre uno viejo de caché. */
  logoUpdatedAt: z.coerce.date().nullable(),
  /** Color de marca `#rrggbb`; null = gris por defecto. Ver `brand-theme.ts`. */
  brandColor: z.string().nullable(),
})
export type Workshop = z.infer<typeof workshopSchema>

export const LOGO_MAX_BYTES = 1024 * 1024
export const LOGO_TYPES = ['image/png', 'image/jpeg'] as const

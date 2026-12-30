import { z } from 'zod'
import { optional } from './fields.ts'

/*
 * Datos fiscales (catálogos del SAT para CFDI 4.0) de clientes y del taller.
 */

/** Régimen fiscal: nombre y si es de personas físicas (`person`), de empresas (`company`) o de ambas. */
const REGIMES = {
  '601': ['General de Ley Personas Morales', 'company'],
  '603': ['Personas Morales con Fines no Lucrativos', 'company'],
  '605': ['Sueldos y Salarios e Ingresos Asimilados a Salarios', 'person'],
  '606': ['Arrendamiento', 'person'],
  '607': ['Enajenación o Adquisición de Bienes', 'person'],
  '608': ['Demás ingresos', 'person'],
  '610': ['Residentes en el Extranjero sin Establecimiento Permanente en México', 'both'],
  '611': ['Ingresos por Dividendos', 'person'],
  '612': ['Personas Físicas con Actividades Empresariales y Profesionales', 'person'],
  '614': ['Ingresos por intereses', 'person'],
  '615': ['Ingresos por obtención de premios', 'person'],
  '616': ['Sin obligaciones fiscales', 'person'],
  '620': ['Sociedades Cooperativas de Producción', 'company'],
  '621': ['Incorporación Fiscal', 'person'],
  '622': ['Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras', 'company'],
  '623': ['Opcional para Grupos de Sociedades', 'company'],
  '624': ['Coordinados', 'company'],
  '625': ['Plataformas Tecnológicas', 'person'],
  '626': ['Simplificado de Confianza (RESICO)', 'both'],
} as const satisfies Record<string, readonly [string, 'person' | 'company' | 'both']>

/** Clave del SAT con su nombre, como va en la factura: "601 General de Ley Personas Morales". */
export const satLabel = (key: string, labels: Record<string, string>) => [key, labels[key]].filter(Boolean).join(' ')

export type TaxRegime = keyof typeof REGIMES
export const TAX_REGIMES = Object.keys(REGIMES) as [TaxRegime, ...TaxRegime[]]
export const TAX_REGIME_LABELS = Object.fromEntries(TAX_REGIMES.map((r) => [r, REGIMES[r][0]])) as Record<TaxRegime, string>
export const taxRegimeSchema = z.enum(TAX_REGIMES, { error: 'Elige el régimen fiscal' })

/** El RFC de una empresa lleva 12 caracteres; el de una persona, 13. */
export const isCompanyRfc = (rfc: string) => rfc.length === 12

/** Regímenes que puede tener quien lleva ese RFC; sin RFC, todos. */
export function regimesFor(rfc: string | null | undefined): TaxRegime[] {
  const clean = rfc?.trim() ?? ''
  if (clean.length !== 12 && clean.length !== 13) return [...TAX_REGIMES]
  const who = isCompanyRfc(clean) ? 'company' : 'person'
  return TAX_REGIMES.filter((r) => REGIMES[r][1] === who || REGIMES[r][1] === 'both')
}

/** Para qué usa el cliente la factura (los que aplican a un taller). */
export const CFDI_USES = ['G03', 'G01', 'I03', 'S01'] as const
export type CfdiUse = (typeof CFDI_USES)[number]
export const CFDI_USE_LABELS: Record<CfdiUse, string> = {
  G03: 'Gastos en general',
  G01: 'Adquisición de mercancías',
  I03: 'Equipo de transporte',
  S01: 'Sin efectos fiscales',
}
export const cfdiUseSchema = z.enum(CFDI_USES, { error: 'Elige para qué la usa' })

/** Regímenes que pueden deducir (usos G e I); los demás solo pueden "Sin efectos fiscales". */
const DEDUCTING: readonly TaxRegime[] = ['601', '603', '606', '612', '620', '621', '622', '623', '624', '625', '626']
export const usesFor = (regime: TaxRegime | null | undefined): CfdiUse[] =>
  !regime || DEDUCTING.includes(regime) ? [...CFDI_USES] : ['S01']

const POSTAL_CODE = /^\d{5}$/
export const postalCodeSchema = z.string().trim().regex(POSTAL_CODE, 'El código postal lleva 5 dígitos')

/** Como lo tiene el SAT: en mayúsculas y con espacios sencillos. */
const fiscalName = (v: string) => v.trim().replace(/\s+/g, ' ').toUpperCase()
export const fiscalNameSchema = z
  .string()
  .transform(fiscalName)
  .pipe(z.string().min(1, 'Escribe el nombre como está en su constancia').max(254, 'Máximo 254 caracteres'))

/** Lista en un formulario: '' cuenta como sin elegir. */
const optionalChoice = <T extends z.ZodType>(schema: T) =>
  z
    .union([schema, z.literal(''), z.null()])
    .transform((v) => (v === '' ? null : v) as z.output<T> | null)

/** Los mismos datos cuando se pueden dejar para después (alta de cliente, datos del taller). */
export const optionalFiscalName = optional(z.string().transform(fiscalName).pipe(z.string().max(254, 'Máximo 254 caracteres')))
export const optionalPostalCode = optional(z.string().refine((v) => v === '' || POSTAL_CODE.test(v), 'El código postal lleva 5 dígitos'))
export const optionalTaxRegime = optionalChoice(taxRegimeSchema)
export const optionalCfdiUse = optionalChoice(cfdiUseSchema)

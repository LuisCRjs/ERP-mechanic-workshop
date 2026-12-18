import { z } from 'zod'
import { optional, optionalText } from './fields.ts'

const required = (message: string, max: number) =>
  z.string().trim().min(1, message).max(max, `Máximo ${max} caracteres`)

/** Placas: se guardan en mayúsculas sin espacios, guiones ni puntos ("abc-123-d" → "ABC123D"). */
export const platesSchema = optional(
  z
    .string()
    .transform((v) => v.toUpperCase().replace(/[\s.-]/g, ''))
    .refine((v) => v === '' || /^[A-Z\dÑ]{4,10}$/.test(v), 'Placas inválidas'),
)

/** VIN (número de serie): 17 caracteres, sin I, O ni Q. Se guarda en mayúsculas. */
export const vinSchema = optional(
  z
    .string()
    .transform((v) => v.toUpperCase().replace(/[\s-]/g, ''))
    .refine((v) => v === '' || /^[A-HJ-NPR-Z\d]{17}$/.test(v), 'VIN inválido (17 caracteres, sin I, O ni Q)'),
)

export const MIN_VEHICLE_YEAR = 1950

/**
 * Año del modelo, opcional. Acepta texto (formulario) o número (lo que manda el
 * front ya validado), para que el esquema sea idempotente.
 */
export const vehicleYearSchema = z
  .union([z.string(), z.number()])
  .nullable()
  .transform((v) => (typeof v === 'string' ? (v.trim() === '' ? null : Number(v.trim())) : v))
  .pipe(
    z
      .number({ error: 'Año inválido' })
      .int('Año inválido')
      .min(MIN_VEHICLE_YEAR, `El año debe ser ${MIN_VEHICLE_YEAR} o posterior`)
      .refine((y) => y <= new Date().getFullYear() + 1, 'Año inválido')
      .nullable(),
  )

export const vehicleInputSchema = z.object({
  customerId: z.uuid('Elige un cliente'),
  plates: platesSchema,
  vin: vinSchema,
  make: required('La marca es obligatoria', 50),
  model: required('El modelo es obligatorio', 50),
  year: vehicleYearSchema,
  /** Número económico: el que la flotilla le pone a la unidad. */
  unitNumber: optionalText(30).default(null),
  color: optionalText(30),
  engine: optionalText(60),
  notes: optionalText(1000),
})
/** Lo que llena el formulario. */
export type VehicleFormValues = z.input<typeof vehicleInputSchema>
/** Lo que recibe la API ya validado y normalizado. */
export type VehicleInput = z.output<typeof vehicleInputSchema>

export const VEHICLES_PER_PAGE = 20

export const searchVehiclesSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  /** Solo los vehículos de este cliente (ficha del cliente). */
  customerId: z.uuid().optional().catch(undefined),
})
export type SearchVehiclesInput = z.infer<typeof searchVehiclesSchema>

export const vehicleSchema = z.object({
  id: z.uuid(),
  customerId: z.uuid(),
  /** Dueño actual, para mostrarlo sin otra petición. */
  customer: z.object({ id: z.uuid(), name: z.string(), phone: z.string() }),
  /** Marca y modelo del catálogo (crece solo al registrar vehículos). */
  makeId: z.uuid(),
  modelId: z.uuid(),
  plates: z.string().nullable(),
  vin: z.string().nullable(),
  unitNumber: z.string().nullable(),
  make: z.string(),
  model: z.string(),
  year: z.number().int().nullable(),
  color: z.string().nullable(),
  engine: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Vehicle = z.infer<typeof vehicleSchema>

export const vehicleListSchema = z.object({
  items: vehicleSchema.array(),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
})
export type VehicleList = z.infer<typeof vehicleListSchema>

/** "Nissan Versa 2019" */
export const vehicleLabel = (v: Pick<Vehicle, 'make' | 'model' | 'year'>) =>
  [v.make, v.model, v.year].filter(Boolean).join(' ')

export const vehicleMakeSchema = z.object({ id: z.uuid(), name: z.string() })
export type VehicleMake = z.infer<typeof vehicleMakeSchema>

export const vehicleModelSchema = z.object({ id: z.uuid(), makeId: z.uuid(), makeName: z.string(), name: z.string() })
export type VehicleModel = z.infer<typeof vehicleModelSchema>

/** Marca y modelo por nombre: se ligan a los del catálogo o se dan de alta. */
export const resolveModelSchema = z.object({
  make: required('La marca es obligatoria', 50),
  model: required('El modelo es obligatorio', 50),
})
export type ResolveModelInput = z.output<typeof resolveModelSchema>

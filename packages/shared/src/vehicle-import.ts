import { z } from 'zod'
import { customerImportResultSchema, customerImportRowSchema } from './customer-import.ts'

/** Importación de vehículos desde CSV: cada renglón llega por nombre de encabezado y la API lo valida. */
export const VEHICLE_IMPORT_COLUMNS = {
  customer: 'Cliente',
  unitNumber: 'No. económico',
  plates: 'Placas',
  vin: 'VIN',
  make: 'Marca',
  model: 'Modelo',
  year: 'Año',
  color: 'Color',
  engine: 'Motor / versión',
  notes: 'Notas',
} as const

export const importVehiclesSchema = z.object({
  rows: customerImportRowSchema.array().min(1, 'El archivo no tiene renglones').max(5000, 'Máximo 5000 renglones'),
})
export type ImportVehiclesInput = z.output<typeof importVehiclesSchema>

/** Mismo reporte que clientes: importados, omitidos (ya existían), avisos y errores por renglón. */
export const vehicleImportResultSchema = customerImportResultSchema
export type VehicleImportResult = z.infer<typeof vehicleImportResultSchema>

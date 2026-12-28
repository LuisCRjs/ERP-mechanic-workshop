import { z } from 'zod'
import { itemDraftInputSchema } from './item-drafts.ts'

/*
 * Paquetes de servicio ("Servicio menor"): una lista genérica de piezas y mano
 * de obra. Al agregarlo a una orden llena los renglones por confirmar, y ahí se
 * elige la refacción que le queda a ese vehículo.
 */

export const servicePackageInputSchema = z.object({
  name: z.string().trim().min(1, 'Escribe el nombre').max(100, 'Máximo 100 caracteres'),
  items: itemDraftInputSchema.array().min(1, 'Agrega al menos un renglón').max(40, 'Máximo 40 renglones'),
})
export type ServicePackageFormValues = z.input<typeof servicePackageInputSchema>
export type ServicePackageInput = z.output<typeof servicePackageInputSchema>

export const servicePackageSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  items: z.object({ kind: itemDraftInputSchema.shape.kind, description: z.string(), quantity: z.string() }).array(),
})
export type ServicePackage = z.infer<typeof servicePackageSchema>

export const addPackageSchema = z.object({ packageId: z.uuid('Elige un paquete') })

/** Para empezar: se abren en el formulario y se ajustan antes de guardar. */
export const PACKAGE_EXAMPLES: ServicePackageFormValues[] = [
  {
    name: 'Servicio menor',
    items: [
      { kind: 'part', description: 'Aceite de motor', quantity: '4' },
      { kind: 'part', description: 'Filtro de aceite', quantity: '1' },
      { kind: 'labor', description: 'Cambio de aceite y filtros', quantity: '1' },
    ],
  },
  {
    name: 'Servicio mayor',
    items: [
      { kind: 'part', description: 'Aceite de motor', quantity: '4' },
      { kind: 'part', description: 'Filtro de aceite', quantity: '1' },
      { kind: 'part', description: 'Filtro de aire', quantity: '1' },
      { kind: 'part', description: 'Filtro de gasolina', quantity: '1' },
      { kind: 'part', description: 'Bujías', quantity: '4' },
      { kind: 'labor', description: 'Afinación', quantity: '1' },
    ],
  },
]

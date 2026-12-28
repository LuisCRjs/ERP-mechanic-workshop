import type { OrderItemFormValues, Part, PartSummary, Service } from '@erp/shared'

/*
 * Cómo se vuelve partida algo del catálogo. La misma regla sirve al elegirlo a
 * mano, al aceptar una sugerencia y a cualquier otra cosa que proponga partidas.
 */

/** Precio vacío = el catálogo no lo tiene: hay que escribirlo. */
export type CatalogItem = Pick<
  OrderItemFormValues,
  'kind' | 'laborMode' | 'partId' | 'serviceId' | 'description' | 'quantity' | 'unitPrice'
>

/** "Filtro de aceite Gonher GP-153" */
export const partDescription = (p: Pick<PartSummary, 'name' | 'partNumber' | 'brand'>) =>
  [p.name, p.brand?.name, p.partNumber].filter(Boolean).join(' ')

/** Precio de la refacción en la lista del cliente; si no tiene ahí, el general. */
export const partPrice = (part: Part, priceListId: string | null) =>
  part.prices.find((x) => x.priceListId === priceListId)?.price ?? part.price

export function itemFromPart(part: Pick<PartSummary, 'id' | 'name' | 'partNumber' | 'brand' | 'price'>, quantity: string): CatalogItem {
  return {
    kind: 'part',
    laborMode: null,
    partId: part.id,
    serviceId: null,
    description: partDescription(part),
    quantity,
    unitPrice: part.price ?? '',
  }
}

/** A precio fijo se respeta la cantidad pedida; por horas, las del servicio × la tarifa del taller. */
export function itemFromService(service: Service, laborRate: string | undefined, quantity: string): CatalogItem {
  const hourly = service.laborMode === 'hourly'
  // Tarifa en 0 = el taller todavía no la captura.
  const rate = laborRate && Number(laborRate) > 0 ? laborRate : ''
  return {
    kind: 'labor',
    laborMode: service.laborMode,
    partId: null,
    serviceId: service.id,
    description: service.name,
    quantity: hourly ? (service.hours ?? '1') : quantity,
    unitPrice: hourly ? rate : (service.price ?? ''),
  }
}

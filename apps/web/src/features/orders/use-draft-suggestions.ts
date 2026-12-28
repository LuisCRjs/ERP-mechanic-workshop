import { draftSearch, type ItemDraft, type OrderDetail, type OrderItemInput, orderItemInputSchema, suggestPart } from '@erp/shared'
import { useQueries, useQuery } from '@tanstack/react-query'
import { customerQueryOptions } from '@/features/customers/api'
import { partsForVehicleQueryOptions } from '@/features/inventory/api'
import { servicesQueryOptions } from '@/features/services/api'
import { workshopQueryOptions } from '@/features/workshop/api'
import { type CatalogItem, itemFromPart, itemFromService } from './catalog-item'

export type DraftSuggestion = { data: OrderItemInput; /** Solo refacciones. */ stock: string | null }

const sameName = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0

/**
 * Lo que conviene poner en cada renglón genérico, para agregarlo con un clic:
 * la refacción que le queda al vehículo o el servicio del catálogo que se llama igual.
 */
export function useDraftSuggestions(order: OrderDetail, drafts: ItemDraft[]): Map<string, DraftSuggestion> {
  const parts = drafts.filter((d) => d.kind === 'part')
  const labor = drafts.filter((d) => d.kind === 'labor')
  const { data: customer } = useQuery({ ...customerQueryOptions(order.customerId), enabled: parts.length > 0 })
  const { data: forVehicle = [] } = useQuery({
    ...partsForVehicleQueryOptions({ vehicleId: order.vehicleId, priceListId: customer?.priceListId ?? undefined }),
    enabled: parts.length > 0 && !!customer,
  })
  const { data: workshop } = useQuery({ ...workshopQueryOptions, enabled: labor.length > 0 })
  const searches = useQueries({ queries: labor.map((d) => servicesQueryOptions({ q: draftSearch(d.description) })) })

  const found = new Map<string, DraftSuggestion>()
  const add = (d: ItemDraft, item: CatalogItem, stock: string | null) => {
    // Sin precio en el catálogo no se propone: hay que abrir la partida y escribirlo.
    const parsed = orderItemInputSchema.safeParse({ ...item, discountPercent: '' })
    if (parsed.success) found.set(d.id, { data: parsed.data, stock })
  }
  for (const d of parts) {
    const p = suggestPart(d, forVehicle)
    if (p) add(d, itemFromPart(p, d.quantity), p.stock)
  }
  labor.forEach((d, i) => {
    // Mientras llega la búsqueda se muestra la anterior: solo vale el que se llama igual.
    const s = searches[i]?.data?.items.find((x) => sameName(x.name, d.description))
    const item = s && itemFromService(s, workshop?.laborRate, d.quantity)
    // Lo gratuito no se agrega solo: lo decide el mostrador.
    if (item && Number(item.unitPrice) > 0) add(d, item, null)
  })
  return found
}

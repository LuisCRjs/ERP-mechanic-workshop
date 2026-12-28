import { draftSearch, type ItemDraft, type OrderDetail, type OrderItemInput, orderItemInputSchema, type Service, suggestPart } from '@erp/shared'
import { useQueries, useQuery } from '@tanstack/react-query'
import { customerQueryOptions } from '@/features/customers/api'
import { partsForVehicleQueryOptions } from '@/features/inventory/api'
import { servicesQueryOptions } from '@/features/services/api'
import { workshopQueryOptions } from '@/features/workshop/api'
import { partDescription } from './item-catalog'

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
  const add = (d: ItemDraft, input: unknown, stock: string | null) => {
    const parsed = orderItemInputSchema.safeParse(input)
    if (parsed.success) found.set(d.id, { data: parsed.data, stock })
  }
  for (const d of parts) {
    const p = suggestPart(d, forVehicle)
    if (!p) continue
    const input = { kind: 'part', laborMode: null, partId: p.id, serviceId: null, description: partDescription(p), quantity: d.quantity, unitPrice: p.price, discountPercent: '' }
    add(d, input, p.stock)
  }
  labor.forEach((d, i) => {
    // Mientras llega la búsqueda se muestra la anterior: solo vale el que se llama igual.
    const s: Service | undefined = searches[i]?.data?.items.find((x) => sameName(x.name, d.description))
    if (!s) return
    const hourly = s.laborMode === 'hourly'
    const unitPrice = hourly ? workshop?.laborRate : s.price
    if (!unitPrice || Number(unitPrice) === 0) return
    const quantity = hourly ? s.hours : d.quantity
    add(d, { kind: 'labor', laborMode: s.laborMode, partId: null, serviceId: s.id, description: s.name, quantity, unitPrice, discountPercent: '' }, null)
  })
  return found
}

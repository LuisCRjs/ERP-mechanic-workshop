import type { CustomerList, OrderList, PartList, VehicleList } from '@erp/shared'
import { keepPreviousData, type QueryClient, queryOptions, useQueryClient } from '@tanstack/react-query'
import { customersQueryOptions } from '@/features/customers/api'
import { partsQueryOptions } from '@/features/inventory/api'
import { ordersQueryOptions } from '@/features/orders/api'
import { vehiclesQueryOptions } from '@/features/vehicles/api'

/** Lo que encontró cada lista; `null` = esa lista no respondió. */
export type SearchResults = {
  orders: OrderList | null
  vehicles: VehicleList | null
  customers: CustomerList | null
  parts: PartList | null
}

/** Una letra suelta trae medio catálogo; un número solo puede ser un folio. */
export const isSearchable = (q: string) => q.length >= 2 || /^\d$/.test(q)

/** Busca lo mismo en las cuatro listas. Si una falla se muestran las demás; si fallan todas, es un error. */
export async function searchEverything(qc: QueryClient, q: string): Promise<SearchResults> {
  const [orders, vehicles, customers, parts] = await Promise.allSettled([
    qc.fetchQuery(ordersQueryOptions({ q })),
    qc.fetchQuery(vehiclesQueryOptions({ q })),
    qc.fetchQuery(customersQueryOptions({ q })),
    qc.fetchQuery(partsQueryOptions({ q })),
  ])
  if (orders.status === 'rejected' && [vehicles, customers, parts].every((r) => r.status === 'rejected')) throw orders.reason
  const value = <T>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : null)
  return { orders: value(orders), vehicles: value(vehicles), customers: value(customers), parts: value(parts) }
}

/** Cada texto es su propia consulta: la respuesta de uno anterior nunca pisa a la del actual. */
export function useSearchOptions(q: string) {
  const qc = useQueryClient()
  return queryOptions({
    queryKey: ['search', q],
    queryFn: () => searchEverything(qc, q),
    enabled: isSearchable(q),
    staleTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
  })
}

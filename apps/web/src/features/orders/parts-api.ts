import {
  type OrderPartsInput,
  orderPartTrackSchema,
  type PartPriceDecision,
  type PartRequestAction,
  pendingPartsSchema,
} from '@erp/shared'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { refresh } from '@/lib/refresh'
import { ordersKeys } from './api'

/** Piezas de las órdenes aprobadas que esperan algo del mostrador. */
export const pendingPartsQueryOptions = queryOptions({
  queryKey: [...ordersKeys.parts, 'pending'],
  queryFn: async () => pendingPartsSchema.parse((await api.get('/orders/parts')).data),
  refetchInterval: 30_000,
})

/** Situación de cada refacción de una orden aprobada. */
export function orderPartsQueryOptions(orderId: string) {
  return queryOptions({
    queryKey: [...ordersKeys.parts, orderId],
    queryFn: async () => orderPartTrackSchema.array().parse((await api.get(`/orders/${orderId}/parts`)).data),
  })
}

/** Mover una pieza puede cambiar el reparto de existencias de otras órdenes: se refresca todo. */
function usePartsMutation<V>(request: (vars: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => void (await request(vars)),
    onSettled: () => refresh(qc, 'orderParts'),
  })
}

export const useOrderParts = () => usePartsMutation((data: OrderPartsInput) => api.post('/orders/parts/order', data))
export const usePartAction = () =>
  usePartsMutation(({ id, action }: { id: string; action: PartRequestAction }) => api.post(`/orders/parts/${id}/action`, { action }))
export const usePartPrice = () =>
  usePartsMutation(({ id, decision }: { id: string; decision: PartPriceDecision }) => api.post(`/orders/parts/${id}/price`, { decision }))

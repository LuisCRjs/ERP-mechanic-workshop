import {
  type ChangeOrderStatusInput,
  type CreateOrderInput,
  draftOrderSchema,
  floorOrderSchema,
  itemDraftSchema,
  orderWorkSchema,
  orderDetailSchema,
  type OrderDetail,
  type OrderDiscountInput,
  type OrderItemInput,
  mechanicSchema,
  orderHistorySchema,
  orderStockLineSchema,
  orderListSchema,
  orderSchema,
  type SearchOrdersInput,
  type UpdateOrderInput,
  vehiclePartHistorySchema,
} from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { inventoryKeys } from '@/features/inventory/api'

export const ordersKeys = {
  all: ['orders'] as const,
  filters: (params: SearchOrdersInput) => [...ordersKeys.all, 'filters', params] as const,
  detail: (id: string) => [...ordersKeys.all, 'detail', id] as const,
  pending: ['orders', 'pending'] as const,
  parts: ['orders', 'parts'] as const,
  floor: ['orders', 'floor'] as const,
  drafts: ['orders', 'drafts'] as const,
  work: (id: string) => [...ordersKeys.all, 'work', id] as const,
  history: (id: string) => [...ordersKeys.all, 'history', id] as const,
  stock: (id: string) => [...ordersKeys.all, 'stock', id] as const,
}

export function ordersQueryOptions(params: SearchOrdersInput) {
  return queryOptions({
    queryKey: ordersKeys.filters(params),
    queryFn: async () => orderListSchema.parse((await api.get('/orders', { params })).data),
    placeholderData: keepPreviousData,
  })
}

export function orderQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.detail(id),
    queryFn: async () => orderDetailSchema.parse((await api.get(`/orders/${id}`)).data),
  })
}

/** Historial (bitácora) de la orden. */
export function orderHistoryQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.history(id),
    queryFn: async () => orderHistorySchema.parse((await api.get(`/orders/${id}/history`)).data),
  })
}

export function useCreateOrder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: CreateOrderInput) => orderSchema.parse((await api.post('/orders', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ordersKeys.all }),
  })
}

export function useUpdateOrder() {
  return useOrderDetailMutation(({ id, data }: { id: string; data: UpdateOrderInput }) => api.put(`/orders/${id}`, data))
}

/**
 * Mutaciones que devuelven la orden con su cotización: se guarda en caché la
 * respuesta (sin volver a pedirla) y se invalidan las listas y su historial.
 */
function useOrderDetailMutation<V>(request: (vars: V) => Promise<{ data: unknown }>, onSaved?: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => orderDetailSchema.parse((await request(vars)).data),
    onSuccess: (order: OrderDetail) => {
      qc.setQueryData(ordersKeys.detail(order.id), order)
      void qc.invalidateQueries({ queryKey: [...ordersKeys.all, 'filters'] })
      void qc.invalidateQueries({ queryKey: ordersKeys.pending })
      void qc.invalidateQueries({ queryKey: ordersKeys.parts })
      void qc.invalidateQueries({ queryKey: ordersKeys.floor })
      void qc.invalidateQueries({ queryKey: ordersKeys.drafts })
      void qc.invalidateQueries({ queryKey: ordersKeys.work(order.id) })
      void qc.invalidateQueries({ queryKey: ordersKeys.history(order.id) })
      void qc.invalidateQueries({ queryKey: ordersKeys.stock(order.id) })
      // El total o el estado cambian el saldo (módulo de cobros: `paymentsKeys`).
      void qc.invalidateQueries({ queryKey: ['payments'] })
      onSaved?.()
    },
  })
}

export function useSaveOrderItem(orderId: string) {
  return useOrderDetailMutation(({ itemId, draftId, data }: { itemId?: string; draftId?: string; data: OrderItemInput }) =>
    draftId
      ? api.post(`/orders/${orderId}/drafts/${draftId}/item`, data)
      : itemId ? api.put(`/orders/${orderId}/items/${itemId}`, data) : api.post(`/orders/${orderId}/items`, data),
  )
}

export function useDeleteOrderItem(orderId: string) {
  return useOrderDetailMutation((itemId: string) => api.delete(`/orders/${orderId}/items/${itemId}`))
}

export function useSetOrderDiscount(orderId: string) {
  return useOrderDetailMutation((discount: OrderDiscountInput) => api.put(`/orders/${orderId}/discount`, discount))
}

/** Bandeja del mostrador. Se consulta sola para avisar cuando llega un diagnóstico. */
export const pendingOrdersQueryOptions = queryOptions({
  queryKey: ordersKeys.pending,
  queryFn: async () => orderSchema.array().parse((await api.get('/orders/pending')).data),
  refetchInterval: 30_000,
})

/** Lo que pidió el mecánico para la orden y todavía no es partida. */
export const itemDraftsQueryOptions = (orderId: string) =>
  queryOptions({
    queryKey: [...ordersKeys.drafts, orderId],
    queryFn: async () => itemDraftSchema.array().parse((await api.get(`/orders/${orderId}/drafts`)).data),
    refetchInterval: 30_000,
  })

/** Pedidos en órdenes ya enviadas o autorizadas. */
export const draftOrdersQueryOptions = queryOptions({
  queryKey: [...ordersKeys.drafts, 'pending'],
  queryFn: async () => draftOrderSchema.array().parse((await api.get('/orders/drafts')).data),
  refetchInterval: 30_000,
})

export function useAddPackage(orderId: string) {
  return useOrderDetailMutation((packageId: string) => api.post(`/orders/${orderId}/packages`, { packageId }))
}

/** Quita un renglón que salió de un paquete. */
export function useRemoveOrderDraft(orderId: string) {
  return useOrderDetailMutation((draftId: string) => api.delete(`/orders/${orderId}/drafts/${draftId}`))
}

export function useDismissDraft(orderId: string) {
  return useOrderDetailMutation(({ draftId, reason }: { draftId: string; reason: string }) =>
    api.post(`/orders/${orderId}/drafts/${draftId}/dismiss`, { reason }),
  )
}

/** En qué va cada orden en proceso. */
export const floorQueryOptions = queryOptions({
  queryKey: ordersKeys.floor,
  queryFn: async () => floorOrderSchema.array().parse((await api.get('/orders/floor')).data),
  refetchInterval: 30_000,
})

/** Tiempo, tareas, revisión y fotos que registró el mecánico. */
export function orderWorkQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.work(id),
    queryFn: async () => orderWorkSchema.parse((await api.get(`/orders/${id}/work`)).data),
    refetchInterval: 30_000,
  })
}

export function useDeleteOrderPhoto(orderId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (photoId: string) => void (await api.delete(`/orders/${orderId}/photos/${photoId}`)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ordersKeys.history(orderId) })
      return qc.invalidateQueries({ queryKey: ordersKeys.work(orderId) })
    },
  })
}

export function useSetQuoteSent(orderId: string) {
  return useOrderDetailMutation((sent: boolean) => api.put(`/orders/${orderId}/quote-sent`, { sent }))
}

export function useTakeOrder(orderId: string) {
  return useOrderDetailMutation((take: boolean) => api.put(`/orders/${orderId}/take`, { take }))
}

/** Mecánicos activos, para asignar la orden. */
export const mechanicsQueryOptions = queryOptions({
  queryKey: ['orders', 'mechanics'],
  queryFn: async () => mechanicSchema.array().parse((await api.get('/orders/mechanics')).data),
})

export function useAssignMechanic(orderId: string) {
  return useOrderDetailMutation((mechanicId: string | null) => api.put(`/orders/${orderId}/mechanic`, { mechanicId }))
}

export function useSetOrderDiagnosis(orderId: string) {
  return useOrderDetailMutation((diagnosis: string | null) => api.put(`/orders/${orderId}/diagnosis`, { diagnosis }))
}

export function useAddOrderNote(orderId: string) {
  return useOrderDetailMutation((text: string) => api.post(`/orders/${orderId}/notes`, { text }))
}

/** Refacciones del catálogo en la orden: cuánto salió del almacén y la existencia actual. */
export function orderStockQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.stock(id),
    queryFn: async () => orderStockLineSchema.array().parse((await api.get(`/orders/${id}/stock`)).data),
  })
}

/** El cambio de estado puede sacar o reponer refacciones: se refrescan existencias. */
export function useChangeOrderStatus(orderId: string) {
  const qc = useQueryClient()
  return useOrderDetailMutation(
    (data: ChangeOrderStatusInput) => api.post(`/orders/${orderId}/status`, data),
    () => void qc.invalidateQueries({ queryKey: inventoryKeys.parts }),
  )
}

/** URL del PDF de la cotización (mismo origen: la cookie de sesión viaja sola). */
export const quotePdfUrl = (orderId: string) => `/api/orders/${orderId}/quote.pdf`

/** Refacciones que se le pusieron antes al vehículo de la orden. */
export function vehiclePartsQueryOptions(orderId: string) {
  return queryOptions({
    queryKey: ['orders', 'vehicle-parts', orderId],
    queryFn: async () => vehiclePartHistorySchema.array().parse((await api.get(`/orders/${orderId}/vehicle-parts`)).data),
  })
}

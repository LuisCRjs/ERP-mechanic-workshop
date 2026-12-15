import {
  type CreateOrderInput,
  orderListSchema,
  orderSchema,
  type SearchOrdersInput,
  type UpdateOrderInput,
} from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const ordersKeys = {
  all: ['orders'] as const,
  filters: (params: SearchOrdersInput) => [...ordersKeys.all, 'filters', params] as const,
  detail: (id: string) => [...ordersKeys.all, 'detail', id] as const,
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
    queryFn: async () => orderSchema.parse((await api.get(`/orders/${id}`)).data),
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
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateOrderInput }) =>
      orderSchema.parse((await api.put(`/orders/${id}`, data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ordersKeys.all }),
  })
}

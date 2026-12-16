import {
  collectionsSchema,
  type CustomerPaymentInput,
  orderPaymentsSchema,
  orderSchema,
  type SearchCollectionsInput,
} from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { ordersKeys } from '@/features/orders/api'
import { api } from '@/lib/api'

export const paymentsKeys = {
  all: ['payments'] as const,
  order: (orderId: string) => [...paymentsKeys.all, 'order', orderId] as const,
  collections: (params: SearchCollectionsInput) => [...paymentsKeys.all, 'collections', params] as const,
  receivables: ['payments', 'receivables'] as const,
}

/** Cobros y devoluciones de la orden, con su saldo. */
export function orderPaymentsQueryOptions(orderId: string) {
  return queryOptions({
    queryKey: paymentsKeys.order(orderId),
    queryFn: async () => orderPaymentsSchema.parse((await api.get(`/payments/orders/${orderId}`)).data),
  })
}

/** Cobros de un rango de fechas con totales por forma de pago. */
export function collectionsQueryOptions(params: SearchCollectionsInput) {
  return queryOptions({
    queryKey: paymentsKeys.collections(params),
    queryFn: async () => collectionsSchema.parse((await api.get('/payments', { params })).data),
    placeholderData: keepPreviousData,
  })
}

/** Órdenes entregadas con saldo pendiente. */
export function receivablesQueryOptions() {
  return queryOptions({
    queryKey: paymentsKeys.receivables,
    queryFn: async () => orderSchema.array().parse((await api.get('/orders/receivables')).data),
  })
}

/**
 * Un cobro cambia el saldo de la orden: se guarda la respuesta y se refrescan
 * la orden (su saldo), las listas, el historial y los resúmenes.
 */
function usePaymentMutation<V>(orderId: string, request: (vars: V) => Promise<{ data: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => orderPaymentsSchema.parse((await request(vars)).data),
    onSuccess: (data) => {
      qc.setQueryData(paymentsKeys.order(orderId), data)
      void qc.invalidateQueries({ queryKey: ordersKeys.all })
      void qc.invalidateQueries({ queryKey: [...paymentsKeys.all, 'collections'] })
      void qc.invalidateQueries({ queryKey: paymentsKeys.receivables })
    },
  })
}

export function useCreateCustomerPayment(orderId: string) {
  return usePaymentMutation(orderId, (data: CustomerPaymentInput) => api.post(`/payments/orders/${orderId}`, data))
}

export function useCancelCustomerPayment(orderId: string) {
  return usePaymentMutation(orderId, ({ id, reason }: { id: string; reason: string }) =>
    api.post(`/payments/${id}/cancel`, { reason }),
  )
}

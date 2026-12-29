import {
  type BankAccountInput,
  bankAccountSchema,
  collectionsSchema,
  type CustomerPaymentInput,
  orderPaymentsSchema,
  orderSchema,
  salesSchema,
  type SearchCollectionsInput,
} from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { refresh } from '@/lib/refresh'

export const paymentsKeys = {
  all: ['payments'] as const,
  order: (orderId: string) => [...paymentsKeys.all, 'order', orderId] as const,
  collections: (params: SearchCollectionsInput) => [...paymentsKeys.all, 'collections', params] as const,
  receivables: ['payments', 'receivables'] as const,
  accounts: ['payments', 'accounts'] as const,
  /** Son órdenes: se refrescan con ellas. */
  sales: (month: string) => ['orders', 'sales', month] as const,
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

/** Ventas sin factura, por el comprobante que les toca. */
export function salesQueryOptions(month: string) {
  return queryOptions({
    queryKey: paymentsKeys.sales(month),
    queryFn: async () => salesSchema.parse((await api.get('/orders/sales', { params: { month } })).data),
    placeholderData: keepPreviousData,
  })
}

export const bankAccountsQueryOptions = queryOptions({
  queryKey: paymentsKeys.accounts,
  queryFn: async () => bankAccountSchema.array().parse((await api.get('/payments/accounts')).data),
})

export function useSaveBankAccount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string | null; data: BankAccountInput }) =>
      bankAccountSchema.parse((await (id ? api.put(`/payments/accounts/${id}`, data) : api.post('/payments/accounts', data))).data),
    onSuccess: () => refresh(qc, 'bankAccount'),
  })
}

export const saleNotePdfUrl = (orderId: string) => `/api/payments/orders/${orderId}/note.pdf`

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
      void refresh(qc, 'customerPayment')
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

export function useSetWantsInvoice(orderId: string) {
  return usePaymentMutation(orderId, (wantsInvoice: boolean) => api.put(`/payments/orders/${orderId}/invoice-choice`, { wantsInvoice }))
}

export function useCreateSaleNote(orderId: string) {
  return usePaymentMutation(orderId, (_: void) => api.post(`/payments/orders/${orderId}/note`))
}

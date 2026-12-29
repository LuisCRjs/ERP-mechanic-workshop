import {
  type CancelInvoiceInput,
  invoiceDraftSchema,
  type InvoiceInput,
  invoiceListSchema,
  invoiceSchema,
  orderInvoicesSchema,
  satProductSchema,
  type SearchInvoicesInput,
} from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { refresh } from '@/lib/refresh'

export const invoicesKeys = {
  all: ['invoices'] as const,
  list: (params: SearchInvoicesInput) => [...invoicesKeys.all, 'list', params] as const,
  order: (orderId: string) => [...invoicesKeys.all, 'order', orderId] as const,
  draft: (orderId: string) => [...invoicesKeys.all, 'draft', orderId] as const,
}

export function invoicesQueryOptions(params: SearchInvoicesInput) {
  return queryOptions({
    queryKey: invoicesKeys.list(params),
    queryFn: async () => invoiceListSchema.parse((await api.get('/invoices', { params })).data),
    placeholderData: keepPreviousData,
  })
}

/** Facturas de la orden y si ya se puede facturar. */
export const orderInvoicesQueryOptions = (orderId: string) =>
  queryOptions({
    queryKey: invoicesKeys.order(orderId),
    queryFn: async () => orderInvoicesSchema.parse((await api.get(`/invoices/orders/${orderId}`)).data),
  })

/** Renglones por facturar. Siempre se pide de nuevo: la cotización o el catálogo pudieron cambiar. */
export const invoiceDraftQueryOptions = (orderId: string) =>
  queryOptions({
    queryKey: invoicesKeys.draft(orderId),
    queryFn: async () => invoiceDraftSchema.parse((await api.get(`/invoices/orders/${orderId}/draft`)).data),
    staleTime: 0,
    gcTime: 0,
  })

/** Búsqueda en el catálogo de productos y servicios del SAT. */
export const satProductsQueryOptions = (q: string) =>
  queryOptions({
    queryKey: ['sat-products', q],
    queryFn: async () => satProductSchema.array().parse((await api.get('/invoices/sat-products', { params: { q } })).data),
    enabled: q.length >= 3,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })

export const invoicePdfUrl = (id: string) => `/api/invoices/${id}/pdf`
export const invoiceXmlUrl = (id: string) => `/api/invoices/${id}/xml`

/** También si falla: el intento queda guardado en la orden. */
function useInvoiceMutation<V>(request: (vars: V) => Promise<{ data: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => invoiceSchema.parse((await request(vars)).data),
    onSettled: () => refresh(qc, 'invoice'),
  })
}

export const useIssueInvoice = (orderId: string) => useInvoiceMutation((data: InvoiceInput) => api.post(`/invoices/orders/${orderId}`, data))
export const useRefreshInvoice = () => useInvoiceMutation((id: string) => api.post(`/invoices/${id}/refresh`))
export const useCancelInvoice = () =>
  useInvoiceMutation(({ id, ...data }: { id: string } & CancelInvoiceInput) => api.post(`/invoices/${id}/cancel`, data))

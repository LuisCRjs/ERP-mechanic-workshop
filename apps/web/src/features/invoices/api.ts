import {
  type CancelInvoiceInput,
  type EmailDocumentInput,
  complementListSchema,
  csdStatusSchema,
  invoiceDraftSchema,
  type InvoiceInput,
  invoiceListSchema,
  invoiceSchema,
  orderInvoicesSchema,
  type PaymentForm,
  paymentComplementSchema,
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
  complements: (month: string) => [...invoicesKeys.all, 'complements', month] as const,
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

/** Certificado con el que se firman las facturas. */
export const certificateQueryOptions = queryOptions({
  queryKey: [...invoicesKeys.all, 'certificate'],
  queryFn: async () => csdStatusSchema.parse((await api.get('/invoices/certificate')).data),
})
export function useUploadCertificate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (files: { cer: File; key: File; password: string }) => {
      const form = new FormData()
      for (const [name, value] of Object.entries(files)) form.set(name, value)
      return csdStatusSchema.parse((await api.put('/invoices/certificate', form)).data)
    },
    onSuccess: (status) => qc.setQueryData(certificateQueryOptions.queryKey, status),
    // La contraseña no se queda en memoria.
    gcTime: 0,
  })
}

/** Complementos de pago: los que faltan y los hechos en el mes. */
export const complementsQueryOptions = (month: string) =>
  queryOptions({
    queryKey: invoicesKeys.complements(month),
    queryFn: async () => complementListSchema.parse((await api.get('/invoices/complements', { params: { month } })).data),
    placeholderData: keepPreviousData,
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

export const complementPdfUrl = (id: string) => `/api/invoices/complements/${id}/pdf`
export const complementXmlUrl = (id: string) => `/api/invoices/complements/${id}/xml`

/** También si falla: el intento queda guardado en la orden. */
function useStampMutation<V, T>(schema: { parse: (data: unknown) => T }, request: (vars: V) => Promise<{ data: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => schema.parse((await request(vars)).data),
    onSettled: () => refresh(qc, 'invoice'),
  })
}

export const useIssueInvoice = (orderId: string) => useStampMutation(invoiceSchema, (data: InvoiceInput) => api.post(`/invoices/orders/${orderId}`, data))
export const useRefreshInvoice = () => useStampMutation(invoiceSchema, (id: string) => api.post(`/invoices/${id}/refresh`))
export const useCancelInvoice = () =>
  useStampMutation(invoiceSchema, ({ id, ...data }: { id: string } & CancelInvoiceInput) => api.post(`/invoices/${id}/cancel`, data))

export const useIssueComplement = () =>
  useStampMutation(paymentComplementSchema, ({ paymentId, ...data }: { paymentId: string; paymentForm: PaymentForm | null }) =>
    api.post(`/invoices/complements/payments/${paymentId}`, data),
  )
export const useRefreshComplement = () => useStampMutation(paymentComplementSchema, (id: string) => api.post(`/invoices/complements/${id}/refresh`))
export const useCancelComplement = () =>
  useStampMutation(paymentComplementSchema, ({ id, ...data }: { id: string } & CancelInvoiceInput) => api.post(`/invoices/complements/${id}/cancel`, data))

/** Manda por correo una factura o un complemento. Si el cliente no tenía correo, se le guarda ese. */
export function useEmailDocument(kind: 'invoice' | 'complement', id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: EmailDocumentInput) => api.post(`/invoices/${kind === 'complement' ? 'complements/' : ''}${id}/email`, data),
    onSuccess: () => refresh(qc, 'documentEmailed'),
  })
}

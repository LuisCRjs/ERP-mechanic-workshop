import {
  type PartSupplierInput,
  partSupplierSchema,
  payableSchema,
  type SearchPayablesInput,
  type SearchSuppliersInput,
  type SupplierInput,
  supplierListSchema,
  type SupplierPaymentInput,
  supplierPaymentSchema,
  supplierSchema,
} from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { inventoryKeys } from '@/features/inventory/api'
import { api } from '@/lib/api'

export const suppliersKeys = {
  all: ['suppliers'] as const,
  filters: (params: SearchSuppliersInput) => [...suppliersKeys.all, 'filters', params] as const,
  detail: (id: string) => [...suppliersKeys.all, 'detail', id] as const,
  payables: (params: SearchPayablesInput) => [...suppliersKeys.all, 'payables', params] as const,
  payments: (id: string) => [...suppliersKeys.all, 'payments', id] as const,
}

export function suppliersQueryOptions(params: SearchSuppliersInput) {
  return queryOptions({
    queryKey: suppliersKeys.filters(params),
    queryFn: async () => supplierListSchema.parse((await api.get('/suppliers', { params })).data),
    placeholderData: keepPreviousData,
  })
}

export function supplierQueryOptions(id: string) {
  return queryOptions({
    queryKey: suppliersKeys.detail(id),
    queryFn: async () => supplierSchema.parse((await api.get(`/suppliers/${id}`)).data),
  })
}

/** Facturas por pagar (de un proveedor o de todos). */
export function payablesQueryOptions(params: SearchPayablesInput) {
  return queryOptions({
    queryKey: suppliersKeys.payables(params),
    queryFn: async () => payableSchema.array().parse((await api.get('/suppliers/payables', { params })).data),
  })
}

export function supplierPaymentsQueryOptions(id: string) {
  return queryOptions({
    queryKey: suppliersKeys.payments(id),
    queryFn: async () => supplierPaymentSchema.array().parse((await api.get(`/suppliers/${id}/payments`)).data),
  })
}

export function useSaveSupplier() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: SupplierInput }) =>
      supplierSchema.parse((id ? await api.put(`/suppliers/${id}`, data) : await api.post('/suppliers', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  })
}

export function useCreateSupplierPayment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: SupplierPaymentInput) => supplierPaymentSchema.parse((await api.post('/suppliers/payments', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  })
}

export function useCancelSupplierPayment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      supplierPaymentSchema.parse((await api.post(`/suppliers/payments/${id}/cancel`, { reason })).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  })
}

// ── Proveedores de una refacción ─────────────────────────────────────────────

export function partSuppliersQueryOptions(partId: string) {
  return queryOptions({
    queryKey: [...inventoryKeys.parts, 'suppliers', partId],
    queryFn: async () => partSupplierSchema.array().parse((await api.get(`/inventory/parts/${partId}/suppliers`)).data),
  })
}

export function useSetPartSupplier(partId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: PartSupplierInput) =>
      partSupplierSchema.array().parse((await api.put(`/inventory/parts/${partId}/suppliers`, data)).data),
    onSuccess: (list) => qc.setQueryData(partSuppliersQueryOptions(partId).queryKey, list),
  })
}

export function useRemovePartSupplier(partId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (supplierId: string) =>
      partSupplierSchema.array().parse((await api.delete(`/inventory/parts/${partId}/suppliers/${supplierId}`)).data),
    onSuccess: (list) => qc.setQueryData(partSuppliersQueryOptions(partId).queryKey, list),
  })
}

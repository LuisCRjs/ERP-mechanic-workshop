import {
  type ApplyCreditNoteInput,
  type CreditNoteInput,
  type CreditNoteMatchInput,
  creditNoteMatchSchema,
  creditNoteSchema,
  creditNoteSummarySchema,
  type PartSupplierInput,
  partSupplierSchema,
  payableSchema,
  returnableLineSchema,
  type SearchCreditNotesInput,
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
  creditNotes: (params: SearchCreditNotesInput) => [...suppliersKeys.all, 'credit-notes', params] as const,
  creditNote: (id: string) => [...suppliersKeys.all, 'credit-note', id] as const,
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

// ── Notas de crédito ─────────────────────────────────────────────────────────

export function creditNotesQueryOptions(params: SearchCreditNotesInput) {
  return queryOptions({
    queryKey: suppliersKeys.creditNotes(params),
    queryFn: async () => creditNoteSummarySchema.array().parse((await api.get('/suppliers/credit-notes', { params })).data),
  })
}

export function creditNoteQueryOptions(id: string) {
  return queryOptions({
    queryKey: suppliersKeys.creditNote(id),
    queryFn: async () => creditNoteSchema.parse((await api.get(`/suppliers/credit-notes/${id}`)).data),
  })
}

/** Lo que se puede devolver de una entrada aplicada (refacciones, cuánto entró y cuánto queda). */
export function returnableQueryOptions(receiptId: string) {
  return queryOptions({
    queryKey: [...inventoryKeys.all, 'returnable', receiptId],
    queryFn: async () => returnableLineSchema.array().parse((await api.get(`/inventory/receipts/${receiptId}/returnable`)).data),
  })
}

/** Reconoce la nota leída del XML o PDF: proveedor, facturas relacionadas y qué devuelve cada concepto. */
export async function matchCreditNote(data: CreditNoteMatchInput) {
  return creditNoteMatchSchema.parse((await api.post('/suppliers/credit-notes/match', data)).data)
}

/** Una nota cambia saldos, lo que se debe y (si devuelve piezas) existencias. */
function useCreditNoteMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: suppliersKeys.all }),
        qc.invalidateQueries({ queryKey: inventoryKeys.all }),
        qc.invalidateQueries({ queryKey: ['expenses'] }),
      ]),
  })
}

export const useCreateCreditNote = () =>
  useCreditNoteMutation(async (data: CreditNoteInput) => creditNoteSchema.parse((await api.post('/suppliers/credit-notes', data)).data))

export const useApplyCreditNote = () =>
  useCreditNoteMutation(async ({ id, data }: { id: string; data: ApplyCreditNoteInput }) =>
    creditNoteSchema.parse((await api.post(`/suppliers/credit-notes/${id}/apply`, data)).data),
  )

export const useCancelCreditNote = () =>
  useCreditNoteMutation(async ({ id, reason }: { id: string; reason: string }) =>
    creditNoteSchema.parse((await api.post(`/suppliers/credit-notes/${id}/cancel`, { reason })).data),
  )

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

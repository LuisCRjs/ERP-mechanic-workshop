import { type SearchCustomersInput, type CustomerInput, customerSchema, customerListSchema, customerImportResultSchema } from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const customersKeys = {
  all: ['customers'] as const,
  filters: (params: SearchCustomersInput) => [...customersKeys.all, 'filters', params] as const,
  detail: (id: string) => [...customersKeys.all, 'detail', id] as const,
}

export function customerQueryOptions(id: string) {
  return queryOptions({
    queryKey: customersKeys.detail(id),
    queryFn: async () => customerSchema.parse((await api.get(`/customers/${id}`)).data),
  })
}

export function customersQueryOptions(params: SearchCustomersInput) {
  return queryOptions({
    queryKey: customersKeys.filters(params),
    queryFn: async () => customerListSchema.parse((await api.get('/customers', { params })).data),
    // Mientras llega la siguiente página o búsqueda, se sigue mostrando la anterior.
    placeholderData: keepPreviousData,
  })
}

export function useSaveCustomer() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: CustomerInput }) =>
      customerSchema.parse((id ? await api.put(`/customers/${id}`, data) : await api.post('/customers', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: customersKeys.all }),
  })
}

/** Importa clientes del CSV del sistema anterior (solo Administrador). */
export function useImportCustomers() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rows: Record<string, string>[]) =>
      customerImportResultSchema.parse((await api.post('/customers/import', { rows })).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: customersKeys.all }),
  })
}

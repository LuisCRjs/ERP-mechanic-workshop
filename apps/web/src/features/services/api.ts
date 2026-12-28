import { type CategoryInput, categorySchema, type SearchServicesInput, type ServiceInput, serviceListSchema, type ServicePackageInput, servicePackageSchema, serviceSchema } from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const servicesKeys = { all: ['services'] as const }

export const serviceCategoriesQueryOptions = queryOptions({
  queryKey: [...servicesKeys.all, 'categories'],
  queryFn: async () => categorySchema.array().parse((await api.get('/services/categories')).data),
})

export function servicesQueryOptions(params: SearchServicesInput) {
  return queryOptions({
    queryKey: [...servicesKeys.all, 'search', params],
    queryFn: async () => serviceListSchema.parse((await api.get('/services', { params })).data),
    placeholderData: keepPreviousData,
  })
}

export function useSaveService() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: ServiceInput }) =>
      serviceSchema.parse((id ? await api.put(`/services/${id}`, data) : await api.post('/services', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: servicesKeys.all }),
  })
}

export function useSaveServiceCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: CategoryInput }) =>
      categorySchema.parse((id ? await api.put(`/services/categories/${id}`, data) : await api.post('/services/categories', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: servicesKeys.all }),
  })
}

export const packagesQueryOptions = queryOptions({
  queryKey: [...servicesKeys.all, 'packages'],
  queryFn: async () => servicePackageSchema.array().parse((await api.get('/services/packages')).data),
})

export function useSavePackage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: ServicePackageInput }) =>
      id ? api.put(`/services/packages/${id}`, data) : api.post('/services/packages', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: packagesQueryOptions.queryKey }),
  })
}

export function useDeletePackage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.delete(`/services/packages/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: packagesQueryOptions.queryKey }),
  })
}

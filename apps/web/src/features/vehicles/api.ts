import { type SearchVehiclesInput, type VehicleInput, vehicleListSchema, vehicleSchema } from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const vehiclesKeys = {
  all: ['vehicles'] as const,
  filters: (params: SearchVehiclesInput) => [...vehiclesKeys.all, 'filters', params] as const,
}

export function vehiclesQueryOptions(params: SearchVehiclesInput) {
  return queryOptions({
    queryKey: vehiclesKeys.filters(params),
    queryFn: async () => vehicleListSchema.parse((await api.get('/vehicles', { params })).data),
    placeholderData: keepPreviousData,
  })
}

export function useSaveVehicle() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: VehicleInput }) =>
      vehicleSchema.parse((id ? await api.put(`/vehicles/${id}`, data) : await api.post('/vehicles', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: vehiclesKeys.all }),
  })
}

export function vehicleQueryOptions(id: string) {
  return queryOptions({
    queryKey: [...vehiclesKeys.all, 'detail', id] as const,
    queryFn: async () => vehicleSchema.parse((await api.get(`/vehicles/${id}`)).data),
  })
}

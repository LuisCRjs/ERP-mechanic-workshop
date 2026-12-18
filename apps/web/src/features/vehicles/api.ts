import { type SearchVehiclesInput, vehicleImportResultSchema, type VehicleInput, vehicleListSchema, vehicleMakeSchema, vehicleModelSchema, vehicleSchema } from '@erp/shared'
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

export const vehicleMakesQueryOptions = queryOptions({
  queryKey: [...vehiclesKeys.all, 'makes'],
  queryFn: async () => vehicleMakeSchema.array().parse((await api.get('/vehicles/makes')).data),
})

export function vehicleModelsQueryOptions(makeId: string | undefined) {
  return queryOptions({
    queryKey: [...vehiclesKeys.all, 'models', makeId ?? null],
    queryFn: async () => vehicleModelSchema.array().parse((await api.get('/vehicles/models', { params: { makeId } })).data),
    enabled: !!makeId,
  })
}

/** Liga marca y modelo escritos al catálogo (o los da de alta) y devuelve el modelo. */
export async function resolveVehicleModel(make: string, model: string) {
  const { data } = await api.post('/vehicles/models', { make, model })
  return vehicleModelSchema.parse(data.model)
}

/** Importa vehículos del CSV (solo Administrador). Los clientes deben existir. */
export function useImportVehicles() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rows: Record<string, string>[]) =>
      vehicleImportResultSchema.parse((await api.post('/vehicles/import', { rows })).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: vehiclesKeys.all }),
  })
}

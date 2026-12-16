import { type WorkshopAppearanceInput, type WorkshopSettingsInput, workshopSchema } from '@erp/shared'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const workshopQueryOptions = queryOptions({
  queryKey: ['workshop'],
  queryFn: async () => workshopSchema.parse((await api.get('/workshop')).data),
  staleTime: 5 * 60_000,
})

/** URL del logo; cambia cuando se sube otro, para no ver uno viejo de caché. */
export const logoUrl = (updatedAt: Date) => `/api/workshop/logo?v=${updatedAt.getTime()}`

function useWorkshopMutation<V>(request: (vars: V) => Promise<{ data: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => workshopSchema.parse((await request(vars)).data),
    onSuccess: (w) => qc.setQueryData(workshopQueryOptions.queryKey, w),
  })
}

export const useSaveWorkshop = () =>
  useWorkshopMutation((data: WorkshopSettingsInput) => api.put('/workshop', data))

export const useSaveAppearance = () =>
  useWorkshopMutation((data: WorkshopAppearanceInput) => api.put('/workshop/appearance', data))

export const useUploadLogo = () =>
  useWorkshopMutation((file: File) => api.put('/workshop/logo', file, { headers: { 'content-type': file.type } }))

export const useRemoveLogo = () => useWorkshopMutation((_: void) => api.delete('/workshop/logo'))

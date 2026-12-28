import {
  type ChangeOrderStatusInput,
  type InspectionResult,
  type ItemDraftsInput,
  type PauseWorkInput,
  type PhotoStage,
  vehicleVisitSchema,
  type WorkOrderDetail,
  workOrderDetailSchema,
  workOrderSchema,
} from '@erp/shared'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const workKeys = {
  list: ['work', 'list'] as const,
  visits: (id: string) => ['work', 'visits', id] as const,
  detail: (id: string) => ['work', 'detail', id] as const,
}

/** Órdenes abiertas del mecánico. Se refresca sola: el mostrador asigna y aprueba mientras la ve. */
export const workQueryOptions = queryOptions({
  queryKey: workKeys.list,
  queryFn: async () => workOrderSchema.array().parse((await api.get('/work')).data),
  refetchInterval: 30_000,
})

export function workOrderQueryOptions(id: string) {
  return queryOptions({
    queryKey: workKeys.detail(id),
    queryFn: async () => workOrderDetailSchema.parse((await api.get(`/work/${id}`)).data),
    refetchInterval: 30_000,
  })
}

function useWorkMutation<V>(request: (vars: V) => Promise<{ data: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => workOrderDetailSchema.parse((await request(vars)).data),
    onSuccess: (order: WorkOrderDetail) => {
      qc.setQueryData(workKeys.detail(order.id), order)
      // Empezar en una orden pausa la otra: su detalle guardado ya no vale.
      void qc.invalidateQueries({ queryKey: ['work', 'detail'], refetchType: 'none' })
      void qc.invalidateQueries({ queryKey: workKeys.list })
    },
  })
}

export const useSetWorkDiagnosis = (id: string) =>
  useWorkMutation((diagnosis: string | null) => api.put(`/work/${id}/diagnosis`, { diagnosis }))

export const useAddWorkNote = (id: string) => useWorkMutation((text: string) => api.post(`/work/${id}/notes`, { text }))

export const useRejectPart = (id: string) =>
  useWorkMutation(({ itemId, note }: { itemId: string; note: string }) => api.post(`/work/${id}/items/${itemId}/reject`, { note }))

export const useChangeWorkStatus = (id: string) =>
  useWorkMutation((data: ChangeOrderStatusInput) => api.post(`/work/${id}/status`, data))

export const usePauseWork = (id: string) => useWorkMutation((data: PauseWorkInput) => api.post(`/work/${id}/pause`, data))
export const useResumeWork = (id: string) => useWorkMutation((_: void) => api.post(`/work/${id}/resume`))

export const useSetTaskDone = (id: string) =>
  useWorkMutation(({ itemId, done }: { itemId: string; done: boolean }) => api.put(`/work/${id}/items/${itemId}/done`, { done }))

export const useSetInspection = (id: string) =>
  useWorkMutation(({ point, result, note }: { point: string; result: InspectionResult | null; note: string }) =>
    api.put(`/work/${id}/inspection/${point}`, { result, note }),
  )

export const useAddPhoto = (id: string) =>
  useWorkMutation(({ stage, data }: { stage: PhotoStage; data: Blob }) =>
    api.post(`/work/${id}/photos`, data, { params: { stage }, headers: { 'content-type': 'image/jpeg' } }),
  )
export const useDeletePhoto = (id: string) => useWorkMutation((photoId: string) => api.delete(`/work/${id}/photos/${photoId}`))

/** Visitas anteriores del vehículo de la orden. */
export const visitsQueryOptions = (id: string) =>
  queryOptions({
    queryKey: workKeys.visits(id),
    queryFn: async () => vehicleVisitSchema.array().parse((await api.get(`/work/${id}/visits`)).data),
  })

export const useAddDrafts = (id: string) => useWorkMutation((data: ItemDraftsInput) => api.post(`/work/${id}/drafts`, data))
export const useRemoveDraft = (id: string) => useWorkMutation((draftId: string) => api.delete(`/work/${id}/drafts/${draftId}`))

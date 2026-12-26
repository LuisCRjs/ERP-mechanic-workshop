import { type ChangeOrderStatusInput, type WorkOrderDetail, workOrderDetailSchema, workOrderSchema } from '@erp/shared'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const workKeys = {
  list: ['work', 'list'] as const,
  detail: (id: string) => ['work', 'detail', id] as const,
}

/** Órdenes abiertas del mecánico. Se refresca sola: el mostrador asigna y aprueba mientras la ve. */
export const workQueryOptions = queryOptions({
  queryKey: workKeys.list,
  queryFn: async () => workOrderSchema.array().parse((await api.get('/work')).data),
  refetchInterval: 60_000,
})

export function workOrderQueryOptions(id: string) {
  return queryOptions({
    queryKey: workKeys.detail(id),
    queryFn: async () => workOrderDetailSchema.parse((await api.get(`/work/${id}`)).data),
    refetchInterval: 60_000,
  })
}

function useWorkMutation<V>(request: (vars: V) => Promise<{ data: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars: V) => workOrderDetailSchema.parse((await request(vars)).data),
    onSuccess: (order: WorkOrderDetail) => {
      qc.setQueryData(workKeys.detail(order.id), order)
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

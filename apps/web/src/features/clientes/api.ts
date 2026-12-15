import { type BuscarClientesInput, type ClienteInput, clienteSchema, paginaClientesSchema } from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const clientesKeys = {
  todos: ['clientes'] as const,
  busqueda: (params: BuscarClientesInput) => [...clientesKeys.todos, 'busqueda', params] as const,
}

export function clientesQueryOptions(params: BuscarClientesInput) {
  return queryOptions({
    queryKey: clientesKeys.busqueda(params),
    queryFn: async () => paginaClientesSchema.parse((await api.get('/clientes', { params })).data),
    // Mientras llega la siguiente página o búsqueda, se sigue mostrando la anterior.
    placeholderData: keepPreviousData,
  })
}

export function useGuardarCliente() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, datos }: { id?: string; datos: ClienteInput }) =>
      clienteSchema.parse((id ? await api.put(`/clientes/${id}`, datos) : await api.post('/clientes', datos)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: clientesKeys.todos }),
  })
}

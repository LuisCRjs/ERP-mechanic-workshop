import {
  type ActualizarUsuarioInput,
  type CambiarPasswordInput,
  type CrearUsuarioInput,
  usuarioSchema,
} from '@erp/shared'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const usuariosQueryOptions = queryOptions({
  queryKey: ['usuarios'],
  queryFn: async () => usuarioSchema.array().parse((await api.get('/usuarios')).data),
})

export function useCrearUsuario() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (datos: CrearUsuarioInput) => usuarioSchema.parse((await api.post('/usuarios', datos)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: usuariosQueryOptions.queryKey }),
  })
}

export function useActualizarUsuario() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...datos }: ActualizarUsuarioInput & { id: string }) =>
      usuarioSchema.parse((await api.patch(`/usuarios/${id}`, datos)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: usuariosQueryOptions.queryKey }),
  })
}

export function useCambiarPassword() {
  return useMutation({
    mutationFn: async ({ id, password }: CambiarPasswordInput & { id: string }) => {
      await api.put(`/usuarios/${id}/password`, { password })
    },
  })
}

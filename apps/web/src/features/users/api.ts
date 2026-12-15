import {
  type UpdateUserInput,
  type ChangePasswordInput,
  type CreateUserInput,
  userSchema,
} from '@erp/shared'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const usersQueryOptions = queryOptions({
  queryKey: ['users'],
  queryFn: async () => userSchema.array().parse((await api.get('/users')).data),
})

export function useCreateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: CreateUserInput) => userSchema.parse((await api.post('/users', data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: usersQueryOptions.queryKey }),
  })
}

export function useUpdateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...data }: UpdateUserInput & { id: string }) =>
      userSchema.parse((await api.patch(`/users/${id}`, data)).data),
    onSuccess: () => qc.invalidateQueries({ queryKey: usersQueryOptions.queryKey }),
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: async ({ id, password }: ChangePasswordInput & { id: string }) => {
      await api.put(`/users/${id}/password`, { password })
    },
  })
}

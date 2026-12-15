import { roleSchema } from '@erp/shared'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { api } from '@/lib/api'

const sessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  workshopId: z.string(),
})
export type SessionUser = z.infer<typeof sessionUserSchema>

export const sessionQueryOptions = queryOptions({
  queryKey: ['session'],
  queryFn: async (): Promise<SessionUser | null> => {
    const { data } = await api.get('/auth/get-session')
    if (!data) return null
    const parsed = sessionUserSchema.safeParse(data.user)
    return parsed.success ? parsed.data : null
  },
  staleTime: 5 * 60_000,
})

/** Usuario actual. Solo usar dentro de rutas protegidas (bajo `_app`). */
export function useCurrentUser(): SessionUser {
  const { data } = useQuery(sessionQueryOptions)
  if (!data) throw new Error('useUsuarioActual fuera de una ruta protegida')
  return data
}

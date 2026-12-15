import { rolSchema } from '@erp/shared'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { api } from '@/lib/api'

const usuarioSesionSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: rolSchema,
  tallerId: z.string(),
})
export type UsuarioSesion = z.infer<typeof usuarioSesionSchema>

export const sesionQueryOptions = queryOptions({
  queryKey: ['sesion'],
  queryFn: async (): Promise<UsuarioSesion | null> => {
    const { data } = await api.get('/auth/get-session')
    if (!data) return null
    const parsed = usuarioSesionSchema.safeParse(data.user)
    return parsed.success ? parsed.data : null
  },
  staleTime: 5 * 60_000,
})

/** Usuario actual. Solo usar dentro de rutas protegidas (bajo `_app`). */
export function useUsuarioActual(): UsuarioSesion {
  const { data } = useQuery(sesionQueryOptions)
  if (!data) throw new Error('useUsuarioActual fuera de una ruta protegida')
  return data
}

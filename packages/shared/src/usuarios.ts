import { z } from 'zod'

export const ROLES = ['admin', 'recepcion', 'mecanico', 'caja'] as const
export const rolSchema = z.enum(ROLES)
export type Rol = z.infer<typeof rolSchema>

export const ROL_ETIQUETAS: Record<Rol, string> = {
  admin: 'Administrador',
  recepcion: 'Recepción',
  mecanico: 'Mecánico',
  caja: 'Caja',
}

const email = z.email('Correo inválido').trim().toLowerCase()
const password = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(128, 'Máximo 128 caracteres')
const nombre = z.string().trim().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Escribe tu contraseña'),
})
export type LoginInput = z.infer<typeof loginSchema>

export const crearUsuarioSchema = z.object({
  name: nombre,
  email,
  password,
  role: rolSchema,
})
export type CrearUsuarioInput = z.infer<typeof crearUsuarioSchema>

export const actualizarUsuarioSchema = z
  .object({
    name: nombre,
    role: rolSchema,
    activo: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nada que actualizar')
export type ActualizarUsuarioInput = z.infer<typeof actualizarUsuarioSchema>

export const cambiarPasswordSchema = z.object({ password })
export type CambiarPasswordInput = z.infer<typeof cambiarPasswordSchema>

export const usuarioSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: rolSchema,
  activo: z.boolean(),
  createdAt: z.coerce.date(),
})
export type Usuario = z.infer<typeof usuarioSchema>

/** Formato de error de la API para que el front pueda mostrar mensajes. */
export const apiErrorSchema = z.object({
  error: z.string(),
  campos: z.record(z.string(), z.array(z.string())).optional(),
})
export type ApiError = z.infer<typeof apiErrorSchema>

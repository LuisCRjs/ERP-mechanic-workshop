import { z } from 'zod'

export const ROLES = ['admin', 'reception', 'mechanic', 'cashier'] as const
export const roleSchema = z.enum(ROLES)
export type Role = z.infer<typeof roleSchema>

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  reception: 'Recepción',
  mechanic: 'Mecánico',
  cashier: 'Caja',
}

const email = z.email('Correo inválido').trim().toLowerCase()
const password = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(128, 'Máximo 128 caracteres')
const nameField = z.string().trim().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Escribe tu contraseña'),
})
export type LoginInput = z.infer<typeof loginSchema>

export const createUserSchema = z.object({
  name: nameField,
  email,
  password,
  role: roleSchema,
})
export type CreateUserInput = z.infer<typeof createUserSchema>

export const updateUserSchema = z
  .object({
    name: nameField,
    role: roleSchema,
    active: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nada que actualizar')
export type UpdateUserInput = z.infer<typeof updateUserSchema>

export const changePasswordSchema = z.object({ password })
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>

export const userSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  active: z.boolean(),
  createdAt: z.coerce.date(),
})
export type User = z.infer<typeof userSchema>

/** Formato de error de la API para que el front pueda mostrar mensajes. */
export const apiErrorSchema = z.object({
  error: z.string(),
  fields: z.record(z.string(), z.array(z.string())).optional(),
})
export type ApiError = z.infer<typeof apiErrorSchema>

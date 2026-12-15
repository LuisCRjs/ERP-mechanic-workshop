import { createAuthClient } from 'better-auth/react'

export const authClient = createAuthClient({ basePath: '/api/auth' })

/** Mensajes en español para los códigos de error de Better Auth. */
export function mensajeErrorAuth(error: { code?: string; status?: number }) {
  if (error.status === 429) return 'Demasiados intentos. Espera un momento y vuelve a intentar.'
  switch (error.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Correo o contraseña incorrectos'
    case 'BANNED_USER':
      return 'Tu cuenta está desactivada. Habla con el administrador.'
    default:
      return 'No se pudo iniciar sesión'
  }
}

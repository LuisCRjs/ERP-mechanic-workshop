import { accounts, type Db, sessions, users, verifications } from '@erp/db'
import { DEFAULT_WORKSHOP_ID } from '@erp/shared'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin } from 'better-auth/plugins'
import { createAccessControl } from 'better-auth/plugins/access'
import { adminAc, defaultStatements } from 'better-auth/plugins/admin/access'

/*
 * Permisos del plugin admin de Better Auth: solo `admin` puede gestionar
 * usuarios. Los permisos de negocio (quién puede ver/crear órdenes, etc.)
 * se aplican en cada módulo con `requiereRol`.
 */
const ac = createAccessControl(defaultStatements)
const withoutAdminPermissions = ac.newRole({ user: [], session: [] })
const roles = {
  admin: ac.newRole(adminAc.statements),
  reception: withoutAdminPermissions,
  mechanic: withoutAdminPermissions,
  cashier: withoutAdminPermissions,
}

export type AuthConfig = {
  db: Db
  secret: string
  baseURL: string
  trustedOrigins?: string[]
  production?: boolean
}

export function createAuth({ db, secret, baseURL, trustedOrigins = [], production = false }: AuthConfig) {
  return betterAuth({
    appName: 'ERP Taller',
    secret,
    baseURL,
    basePath: '/api/auth',
    trustedOrigins: [baseURL, ...trustedOrigins],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { users, sessions, accounts, verifications },
    }),
    user: {
      modelName: 'users',
      additionalFields: {
        workshopId: { type: 'string', required: true, input: false, defaultValue: DEFAULT_WORKSHOP_ID },
      },
    },
    session: {
      modelName: 'sessions',
      expiresIn: 60 * 60 * 24 * 7, // 7 días
      updateAge: 60 * 60 * 24, // se renueva una vez al día de uso
    },
    account: { modelName: 'accounts' },
    verification: { modelName: 'verifications' },
    // Sin registro público: las cuentas las crea un administrador.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8 },
    // Las cookies llevan `Secure` automáticamente cuando baseURL es https.
    advanced: { database: { generateId: 'uuid' } },
    rateLimit: { enabled: production },
    plugins: [admin({ ac, roles, adminRoles: ['admin'], defaultRole: 'mechanic' })],
  })
}

export type Auth = ReturnType<typeof createAuth>

import {
  type UpdateUserInput,
  type CreateUserInput,
  type User,
  roleSchema,
} from '@erp/shared'
import { APIError } from 'better-auth/api'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { Auth } from './auth.ts'
import type { UserRow, UsersRepo } from './repo.ts'

function toUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: roleSchema.parse(row.role),
    active: !row.banned,
    createdAt: row.createdAt,
  }
}

/** Traduce errores de Better Auth a errores de negocio con mensaje en español. */
function translate(err: unknown): never {
  if (err instanceof APIError) {
    const code = (err.body as { code?: string } | undefined)?.code ?? ''
    if (code.startsWith('USER_ALREADY_EXISTS')) {
      throw new BusinessError(409, 'Ya existe un usuario con ese correo')
    }
    if (code.startsWith('PASSWORD_TOO')) throw new BusinessError(400, 'Contraseña inválida')
  }
  throw err
}

export function createUsersService({ auth, repo }: { auth: Auth; repo: UsersRepo }) {
  async function get(workshopId: string, id: string) {
    const row = await repo.findById(workshopId, id)
    if (!row) throw notFound('Usuario')
    return row
  }

  return {
    async list(actor: SessionUser) {
      return (await repo.list(actor.workshopId)).map(toUser)
    },

    /** Id y nombre de varios usuarios, para otros módulos. Ignora los que no existen. */
    async getNames(actor: Pick<SessionUser, 'workshopId'>, ids: string[]) {
      return repo.getNames(actor.workshopId, [...new Set(ids)])
    },

    /** Mecánicos activos del taller. */
    async activeMechanics(actor: Pick<SessionUser, 'workshopId'>) {
      return repo.listActiveMechanics(actor.workshopId)
    },

    async create(actor: SessionUser, input: CreateUserInput, headers: Headers) {
      const { user } = await auth.api
        .createUser({
          headers,
          body: { ...input, data: { workshopId: actor.workshopId } },
        })
        .catch(translate)
      return toUser(await get(actor.workshopId, user.id))
    },

    async update(actor: SessionUser, id: string, input: UpdateUserInput, headers: Headers) {
      const current = await get(actor.workshopId, id)
      const isSelf = actor.id === id

      if (isSelf && input.active === false) {
        throw new BusinessError(400, 'No puedes desactivar tu propia cuenta')
      }
      if (isSelf && input.role && input.role !== 'admin') {
        throw new BusinessError(400, 'No puedes quitarte el rol de administrador')
      }
      const stopsBeingActiveAdmin =
        current.role === 'admin' &&
        !current.banned &&
        ((input.role && input.role !== 'admin') || input.active === false)
      if (stopsBeingActiveAdmin && (await repo.countActiveAdmins(actor.workshopId)) <= 1) {
        throw new BusinessError(400, 'Debe quedar al menos un administrador activo')
      }

      if (input.name !== undefined && input.name !== current.name) {
        await auth.api.adminUpdateUser({ headers, body: { userId: id, data: { name: input.name } } })
      }
      if (input.role !== undefined && input.role !== current.role) {
        await auth.api.setRole({ headers, body: { userId: id, role: input.role } })
      }
      if (input.active === false && !current.banned) {
        // banUser también revoca todas sus sesiones.
        await auth.api.banUser({ headers, body: { userId: id, banReason: 'Desactivado por un administrador' } })
      }
      if (input.active === true && current.banned) {
        await auth.api.unbanUser({ headers, body: { userId: id } })
      }
      return toUser(await get(actor.workshopId, id))
    },

    /** Cierra las sesiones abiertas: quien ya había entrado con la contraseña anterior queda fuera. */
    async changePassword(actor: SessionUser, id: string, password: string, headers: Headers) {
      await get(actor.workshopId, id)
      await auth.api.setUserPassword({ headers, body: { userId: id, newPassword: password } }).catch(translate)
      // Si es la propia, se conserva solo la sesión desde la que la cambió.
      if (actor.id === id) await auth.api.revokeOtherSessions({ headers })
      else await auth.api.revokeUserSessions({ headers, body: { userId: id } })
    },

    /**
     * Crea el primer administrador del taller si todavía no hay ninguno.
     * Se llama al arrancar la API con ADMIN_EMAIL / ADMIN_PASSWORD.
     */
    async ensureInitialAdmin(workshopId: string, data: { email: string; password: string; name: string }) {
      if ((await repo.countAdmins(workshopId)) > 0) return false
      // Sin headers = llamada de servidor de confianza (permitida por el plugin admin).
      await auth.api.createUser({ body: { ...data, role: 'admin', data: { workshopId } } }).catch(translate)
      return true
    },
  }
}

export type UsersService = ReturnType<typeof createUsersService>

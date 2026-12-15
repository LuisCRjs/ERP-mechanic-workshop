import {
  type ActualizarUsuarioInput,
  type CrearUsuarioInput,
  type Usuario,
  rolSchema,
} from '@erp/shared'
import { APIError } from 'better-auth/api'
import { ErrorDeNegocio, noEncontrado } from '../../lib/errores.ts'
import type { UsuarioSesion } from '../../middleware/auth.ts'
import type { Auth } from './auth.ts'
import type { FilaUsuario, UsuariosRepo } from './repo.ts'

function aUsuario(fila: FilaUsuario): Usuario {
  return {
    id: fila.id,
    name: fila.name,
    email: fila.email,
    role: rolSchema.parse(fila.role),
    activo: !fila.banned,
    createdAt: fila.createdAt,
  }
}

/** Traduce errores de Better Auth a errores de negocio con mensaje en español. */
function traducir(err: unknown): never {
  if (err instanceof APIError) {
    const code = (err.body as { code?: string } | undefined)?.code ?? ''
    if (code.startsWith('USER_ALREADY_EXISTS')) {
      throw new ErrorDeNegocio(409, 'Ya existe un usuario con ese correo')
    }
    if (code.startsWith('PASSWORD_TOO')) throw new ErrorDeNegocio(400, 'Contraseña inválida')
  }
  throw err
}

export function createUsuariosService({ auth, repo }: { auth: Auth; repo: UsuariosRepo }) {
  async function obtener(tallerId: string, id: string) {
    const fila = await repo.buscar(tallerId, id)
    if (!fila) throw noEncontrado('Usuario')
    return fila
  }

  return {
    async listar(actor: UsuarioSesion) {
      return (await repo.listar(actor.tallerId)).map(aUsuario)
    },

    async crear(actor: UsuarioSesion, input: CrearUsuarioInput, headers: Headers) {
      const { user } = await auth.api
        .createUser({
          headers,
          body: { ...input, data: { tallerId: actor.tallerId } },
        })
        .catch(traducir)
      return aUsuario(await obtener(actor.tallerId, user.id))
    },

    async actualizar(actor: UsuarioSesion, id: string, input: ActualizarUsuarioInput, headers: Headers) {
      const actual = await obtener(actor.tallerId, id)
      const esUnoMismo = actor.id === id

      if (esUnoMismo && input.activo === false) {
        throw new ErrorDeNegocio(400, 'No puedes desactivar tu propia cuenta')
      }
      if (esUnoMismo && input.role && input.role !== 'admin') {
        throw new ErrorDeNegocio(400, 'No puedes quitarte el rol de administrador')
      }
      const dejaDeSerAdminActivo =
        actual.role === 'admin' &&
        !actual.banned &&
        ((input.role && input.role !== 'admin') || input.activo === false)
      if (dejaDeSerAdminActivo && (await repo.contarAdminsActivos(actor.tallerId)) <= 1) {
        throw new ErrorDeNegocio(400, 'Debe quedar al menos un administrador activo')
      }

      if (input.name !== undefined && input.name !== actual.name) {
        await auth.api.adminUpdateUser({ headers, body: { userId: id, data: { name: input.name } } })
      }
      if (input.role !== undefined && input.role !== actual.role) {
        await auth.api.setRole({ headers, body: { userId: id, role: input.role } })
      }
      if (input.activo === false && !actual.banned) {
        // banUser también revoca todas sus sesiones.
        await auth.api.banUser({ headers, body: { userId: id, banReason: 'Desactivado por un administrador' } })
      }
      if (input.activo === true && actual.banned) {
        await auth.api.unbanUser({ headers, body: { userId: id } })
      }
      return aUsuario(await obtener(actor.tallerId, id))
    },

    async cambiarPassword(actor: UsuarioSesion, id: string, password: string, headers: Headers) {
      await obtener(actor.tallerId, id)
      await auth.api.setUserPassword({ headers, body: { userId: id, newPassword: password } }).catch(traducir)
    },

    /**
     * Crea el primer administrador del taller si todavía no hay ninguno.
     * Se llama al arrancar la API con ADMIN_EMAIL / ADMIN_PASSWORD.
     */
    async asegurarAdminInicial(tallerId: string, datos: { email: string; password: string; name: string }) {
      if ((await repo.contarAdmins(tallerId)) > 0) return false
      // Sin headers = llamada de servidor de confianza (permitida por el plugin admin).
      await auth.api.createUser({ body: { ...datos, role: 'admin', data: { tallerId } } }).catch(traducir)
      return true
    },
  }
}

export type UsuariosService = ReturnType<typeof createUsuariosService>

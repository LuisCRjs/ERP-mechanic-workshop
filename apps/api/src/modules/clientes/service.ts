import type { FilaCliente } from '@erp/db'
import { type BuscarClientesInput, type Cliente, CLIENTES_POR_PAGINA, type ClienteInput } from '@erp/shared'
import { noEncontrado } from '../../lib/errores.ts'
import type { UsuarioSesion } from '../../middleware/auth.ts'
import type { ClientesRepo } from './repo.ts'

function aCliente(f: FilaCliente): Cliente {
  return {
    id: f.id,
    nombre: f.nombre,
    telefono: f.telefono,
    email: f.email,
    rfc: f.rfc,
    direccion: f.direccion,
    notas: f.notas,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  }
}

export function createClientesService({ repo }: { repo: ClientesRepo }) {
  return {
    async buscar(actor: UsuarioSesion, { q, pagina = 1 }: BuscarClientesInput) {
      const porPagina = CLIENTES_POR_PAGINA
      const { items, total } = await repo.buscar(actor.tallerId, {
        q: q || undefined,
        limite: porPagina,
        desde: (pagina - 1) * porPagina,
      })
      return { items: items.map(aCliente), total, pagina, porPagina }
    },

    /** Lo usarán otros módulos (vehículos, órdenes) para validar que el cliente existe. */
    async obtener(actor: Pick<UsuarioSesion, 'tallerId'>, id: string) {
      const fila = await repo.obtener(actor.tallerId, id)
      if (!fila) throw noEncontrado('Cliente')
      return aCliente(fila)
    },

    async crear(actor: UsuarioSesion, datos: ClienteInput) {
      return aCliente(await repo.crear(actor.tallerId, datos))
    },

    async actualizar(actor: UsuarioSesion, id: string, datos: ClienteInput) {
      const fila = await repo.actualizar(actor.tallerId, id, datos)
      if (!fila) throw noEncontrado('Cliente')
      return aCliente(fila)
    },
  }
}

export type ClientesService = ReturnType<typeof createClientesService>

import { and, asc, count, type Db, eq, usuarios } from '@erp/db'

const columnas = {
  id: usuarios.id,
  name: usuarios.name,
  email: usuarios.email,
  role: usuarios.role,
  banned: usuarios.banned,
  createdAt: usuarios.createdAt,
}

export function createUsuariosRepo(db: Db) {
  return {
    listar(tallerId: string) {
      return db.select(columnas).from(usuarios).where(eq(usuarios.tallerId, tallerId)).orderBy(asc(usuarios.name))
    },

    async buscar(tallerId: string, id: string) {
      const [fila] = await db
        .select(columnas)
        .from(usuarios)
        .where(and(eq(usuarios.tallerId, tallerId), eq(usuarios.id, id)))
      return fila ?? null
    },

    async contarAdminsActivos(tallerId: string) {
      const [fila] = await db
        .select({ n: count() })
        .from(usuarios)
        .where(and(eq(usuarios.tallerId, tallerId), eq(usuarios.role, 'admin'), eq(usuarios.banned, false)))
      return fila?.n ?? 0
    },

    async contarAdmins(tallerId: string) {
      const [fila] = await db
        .select({ n: count() })
        .from(usuarios)
        .where(and(eq(usuarios.tallerId, tallerId), eq(usuarios.role, 'admin')))
      return fila?.n ?? 0
    },
  }
}

export type UsuariosRepo = ReturnType<typeof createUsuariosRepo>
export type FilaUsuario = Awaited<ReturnType<UsuariosRepo['listar']>>[number]

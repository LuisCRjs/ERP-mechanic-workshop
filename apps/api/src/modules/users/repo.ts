import { and, asc, count, type Db, eq, inArray, spanishOrder, users } from '@erp/db'

const columns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  banned: users.banned,
  createdAt: users.createdAt,
}

export function createUsersRepo(db: Db) {
  return {
    list(workshopId: string) {
      return db.select(columns).from(users).where(eq(users.workshopId, workshopId)).orderBy(asc(spanishOrder(users.name)))
    },

    async findById(workshopId: string, id: string) {
      const [row] = await db
        .select(columns)
        .from(users)
        .where(and(eq(users.workshopId, workshopId), eq(users.id, id)))
      return row ?? null
    },

    /** Nombres de varios usuarios (para mostrar quién hizo algo en otros módulos). */
    async getNames(workshopId: string, ids: string[]) {
      if (ids.length === 0) return []
      return db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(and(eq(users.workshopId, workshopId), inArray(users.id, ids)))
    },

    /** Mecánicos activos, para asignarles órdenes. */
    listActiveMechanics(workshopId: string) {
      return db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(and(eq(users.workshopId, workshopId), eq(users.role, 'mechanic'), eq(users.banned, false)))
        .orderBy(asc(spanishOrder(users.name)))
    },

    async countActiveAdmins(workshopId: string) {
      const [row] = await db
        .select({ n: count() })
        .from(users)
        .where(and(eq(users.workshopId, workshopId), eq(users.role, 'admin'), eq(users.banned, false)))
      return row?.n ?? 0
    },

    async countAdmins(workshopId: string) {
      const [row] = await db
        .select({ n: count() })
        .from(users)
        .where(and(eq(users.workshopId, workshopId), eq(users.role, 'admin')))
      return row?.n ?? 0
    },
  }
}

export type UsersRepo = ReturnType<typeof createUsersRepo>
export type UserRow = Awaited<ReturnType<UsersRepo['list']>>[number]

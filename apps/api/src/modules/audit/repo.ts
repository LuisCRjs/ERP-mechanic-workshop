import { and, asc, auditLog, type DbConn, eq } from '@erp/db'

export type NewAuditEntry = {
  entityType: string
  entityId: string
  action: string
  actorId: string
  data: unknown
}

export function createAuditRepo(db: DbConn) {
  return {
    async insert(workshopId: string, entry: NewAuditEntry) {
      await db.insert(auditLog).values({ ...entry, workshopId })
    },

    /** Eventos de una entidad, del más antiguo al más reciente. */
    list(workshopId: string, entityType: string, entityId: string) {
      return db
        .select()
        .from(auditLog)
        .where(
          and(eq(auditLog.workshopId, workshopId), eq(auditLog.entityType, entityType), eq(auditLog.entityId, entityId)),
        )
        .orderBy(asc(auditLog.createdAt), asc(auditLog.id))
    },
  }
}

export type AuditRepo = ReturnType<typeof createAuditRepo>

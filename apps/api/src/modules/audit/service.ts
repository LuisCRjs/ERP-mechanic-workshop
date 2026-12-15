import type { SessionUser } from '../../middleware/auth.ts'
import type { UsersService } from '../users/service.ts'
import type { AuditRepo } from './repo.ts'

/**
 * Bitácora de auditoría: quién cambió qué y cuándo. Genérica: cada módulo decide
 * qué tipo de entidad, qué acciones y qué datos registra. Para que el evento y el
 * cambio se guarden juntos, el servicio se crea sobre la misma transacción.
 */
export function createAuditService({ repo, users }: { repo: AuditRepo; users: Pick<UsersService, 'getNames'> }) {
  return {
    record(actor: SessionUser, entry: { entityType: string; entityId: string; action: string; data: unknown }) {
      return repo.insert(actor.workshopId, { ...entry, actorId: actor.id })
    },

    /** Eventos de una entidad con el nombre de quién los hizo, del más antiguo al más reciente. */
    async list(actor: SessionUser, entityType: string, entityId: string) {
      const rows = await repo.list(actor.workshopId, entityType, entityId)
      const names = new Map((await users.getNames(actor, rows.map((r) => r.actorId))).map((u) => [u.id, u.name]))
      return rows.map((r) => ({
        id: r.id,
        at: r.createdAt,
        actor: { id: r.actorId, name: names.get(r.actorId) ?? 'Usuario eliminado' },
        action: r.action,
        data: r.data,
      }))
    },
  }
}

export type AuditService = ReturnType<typeof createAuditService>

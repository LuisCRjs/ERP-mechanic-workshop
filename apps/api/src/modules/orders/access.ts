import type { ServiceOrderRow } from '@erp/db'
import { ORDER_AUDIT_ENTITY, type OrderEventData } from '@erp/shared'
import { notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { OrderUnit } from './service.ts'

/** El mecánico solo ve y trabaja las órdenes que tiene asignadas; las demás no existen para él. */
export function visible(actor: SessionUser, row: ServiceOrderRow | null): ServiceOrderRow {
  if (!row || (actor.role === 'mechanic' && row.mechanicId !== actor.id)) throw notFound('Orden')
  return row
}

/** Registra un evento de la orden en la bitácora (con la conexión de la unidad: misma transacción). */
export const logEvent = (unit: Pick<OrderUnit, 'audit'>, actor: SessionUser, orderId: string, event: OrderEventData) =>
  unit.audit.record(actor, { entityType: ORDER_AUDIT_ENTITY, entityId: orderId, ...event })

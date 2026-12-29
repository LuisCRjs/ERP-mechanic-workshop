import type { SessionUser } from '../../middleware/auth.ts'
import type { InventoryRepo } from './repo.ts'

/** Cantidad en milésimas enteras (la precisión de las existencias), para sumar sin errores de redondeo. */
export const toThousandths = (q: string) => Math.round(Number(q) * 1000)
export const fromThousandths = (n: number) => (n / 1000).toFixed(3)

/** Salida (`quantity` > 0) o devolución (< 0) de una refacción por una partida de la orden. */
export type OrderStockMove = { itemId: string; partId: string; quantity: string }

/**
 * Almacén para el módulo de órdenes, sobre la conexión que se le dé: las salidas
 * se registran en la misma transacción que el cambio de estado de la orden.
 * Qué sale y cuándo lo decide el módulo de órdenes; aquí solo se registra.
 */
export function createOrderStock(repo: InventoryRepo) {
  return {
    /** Neto que ha salido por cada partida de la orden. */
    issued: (actor: SessionUser, orderId: string) => repo.issuedForOrder(actor.workshopId, orderId),

    /** Existencia, código y unidad de las refacciones. */
    stockOf: (actor: SessionUser, partIds: string[]) => repo.stockOf(actor.workshopId, [...new Set(partIds)]),

    /** A quién se le compra cada refacción, del más conveniente al menos. */
    suppliersOf: (actor: SessionUser, partIds: string[]) => repo.suppliersOfParts(actor.workshopId, [...new Set(partIds)]),

    /**
     * Registra salidas al último costo de la refacción y devoluciones al costo
     * con que salieron. La existencia puede quedar negativa.
     */
    async move(actor: SessionUser, orderId: string, moves: OrderStockMove[]) {
      if (moves.length === 0) return
      const w = actor.workshopId
      const [locationId, issued, parts] = await Promise.all([
        repo.defaultLocationId(w),
        repo.issuedForOrder(w, orderId),
        repo.stockOf(w, [...new Set(moves.map((m) => m.partId))]),
      ])
      const outCost = new Map(issued.map((r) => [r.orderItemId, r.unitCost]))
      const lastCost = new Map(parts.map((p) => [p.id, p.lastCost]))
      for (const m of moves) {
        const n = toThousandths(m.quantity)
        if (n === 0) continue
        await repo.recordMovement(w, {
          partId: m.partId,
          locationId,
          type: n > 0 ? 'order_out' : 'order_return',
          quantity: fromThousandths(-n),
          unitCost: (n > 0 ? lastCost.get(m.partId) : (outCost.get(m.itemId) ?? lastCost.get(m.partId))) ?? '0',
          orderId,
          orderItemId: m.itemId,
          createdById: actor.id,
        })
      }
    },
  }
}

export type OrderStock = ReturnType<typeof createOrderStock>

/** Claves del SAT de las refacciones, para facturarlas (sobre la conexión que se le dé). */
export function createPartSatKeys(repo: Pick<InventoryRepo, 'satKeys' | 'learnSatKey'>) {
  return {
    get: (actor: SessionUser, ids: string[]) => repo.satKeys(actor.workshopId, [...new Set(ids)]),
    /** La clave que se eligió al facturar se queda en la refacción si no tenía. */
    learn: (actor: SessionUser, partId: string, satProductKey: string) => repo.learnSatKey(actor.workshopId, partId, satProductKey),
  }
}
export type PartSatKeys = ReturnType<typeof createPartSatKeys>

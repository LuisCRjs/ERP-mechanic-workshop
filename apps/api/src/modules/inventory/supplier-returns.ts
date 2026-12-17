import type { ReturnableLine } from '@erp/shared'
import { BusinessError } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import { fromThousandths, toThousandths } from './order-stock.ts'
import type { InventoryRepo } from './repo.ts'

/** Pieza que se devuelve al proveedor: de qué entrada, qué refacción y cuántas. */
export type SupplierReturnMove = { receiptId: string; partId: string; quantity: string }

const key = (receiptId: string, partId: string) => `${receiptId}:${partId}`

/**
 * Almacén para las notas de crédito (módulo `suppliers`), sobre la conexión que
 * se le dé: la devolución se registra en la misma transacción que la nota. Las
 * piezas salen al costo con que entraron en esa entrada.
 */
export function createSupplierReturnStock(repo: InventoryRepo) {
  /** Lo que se puede devolver de cada refacción de las entradas aplicadas. */
  async function returnable(actor: SessionUser, receiptIds: string[]) {
    const ids = [...new Set(receiptIds)]
    const [received, returned] = await Promise.all([
      repo.receivedByReceipt(actor.workshopId, ids),
      repo.returnedToSupplier(actor.workshopId, { receiptIds: ids }),
    ])
    const back = new Map(returned.map((r) => [key(r.receiptId, r.partId), toThousandths(r.returned)]))
    return received
      .filter((r) => r.status === 'applied')
      .map((r) => {
        const out = back.get(key(r.receiptId, r.partId)) ?? 0
        return { ...r, returnedN: out, availableN: toThousandths(r.received) - out }
      })
  }

  return {
    async returnable(actor: SessionUser, receiptIds: string[]): Promise<ReturnableLine[]> {
      return (await returnable(actor, receiptIds)).map((r) => ({
        receiptId: r.receiptId,
        receiptNumber: r.receiptNumber,
        part: { id: r.partId, code: r.code, name: r.name, partNumber: r.partNumber },
        received: r.received,
        returned: fromThousandths(r.returnedN),
        available: fromThousandths(r.availableN),
        unitCost: r.unitCost,
      }))
    },

    /**
     * Saca del almacén las piezas devueltas. Cada una debe venir de una entrada
     * aplicada del mismo proveedor y no pasar de lo que queda por devolver de
     * ella. Los errores llevan el índice del concepto (`lines.<i>.quantity`).
     */
    async record(actor: SessionUser, creditNoteId: string, supplierId: string, moves: (SupplierReturnMove & { index: number })[]) {
      if (moves.length === 0) return
      const rows = new Map((await returnable(actor, moves.map((m) => m.receiptId))).map((r) => [key(r.receiptId, r.partId), r]))
      const asked = new Map<string, number>()
      for (const m of moves) {
        const row = rows.get(key(m.receiptId, m.partId))
        const field = { [`lines.${m.index}.partId`]: ['La refacción no está en esa entrada'] }
        if (!row) throw new BusinessError(400, 'La refacción no está en esa entrada (o la entrada no está aplicada)', field)
        if (row.supplierId !== supplierId) {
          throw new BusinessError(400, 'La entrada es de otro proveedor', { [`lines.${m.index}.receiptId`]: ['La entrada es de otro proveedor'] })
        }
        const total = (asked.get(key(m.receiptId, m.partId)) ?? 0) + toThousandths(m.quantity)
        asked.set(key(m.receiptId, m.partId), total)
        if (total > row.availableN) {
          const message = `Solo quedan ${fromThousandths(row.availableN).replace(/\.?0+$/, '')} por devolver de esa entrada`
          throw new BusinessError(400, message, { [`lines.${m.index}.quantity`]: [message] })
        }
      }
      for (const m of moves) {
        const row = rows.get(key(m.receiptId, m.partId))!
        await repo.recordMovement(actor.workshopId, {
          partId: m.partId,
          locationId: row.locationId,
          type: 'supplier_return',
          quantity: fromThousandths(-toThousandths(m.quantity)),
          unitCost: row.unitCost,
          receiptId: m.receiptId,
          creditNoteId,
          createdById: actor.id,
        })
      }
    },

    /** Regresa al almacén lo que la nota había devuelto (al cancelarla). */
    async reverse(actor: SessionUser, creditNoteId: string) {
      for (const r of await repo.returnedToSupplier(actor.workshopId, { creditNoteId })) {
        const n = toThousandths(r.returned)
        if (n <= 0) continue
        await repo.recordMovement(actor.workshopId, {
          partId: r.partId,
          locationId: r.locationId,
          type: 'supplier_return_cancel',
          quantity: fromThousandths(n),
          unitCost: r.unitCost,
          receiptId: r.receiptId,
          creditNoteId,
          createdById: actor.id,
        })
      }
    },
  }
}

export type SupplierReturnStock = ReturnType<typeof createSupplierReturnStock>

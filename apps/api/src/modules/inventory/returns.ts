import { type CreditNoteMatch, partNumberKey, type ReturnableLine } from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { InventoryContext } from './context.ts'
import { fromThousandths, toThousandths } from './order-stock.ts'
import { createSupplierReturnStock } from './supplier-returns.ts'

type ProposeReturnsInput = {
  supplierId: string
  receiptIds: string[]
  lines: { code: string | null; description: string; quantity: string }[]
}

type ReturnProposal = CreditNoteMatch['lines'][number]

/**
 * Devoluciones al proveedor vistas desde la nota de crédito: qué se puede
 * devolver de una entrada y qué pieza devuelve cada concepto de la nota. El
 * código reconoce la clave del proveedor o el número de parte; lo que quede lo
 * propone la IA, eligiendo solo entre las piezas de las entradas relacionadas.
 */
export function createReturns(ctx: InventoryContext) {
  const { repo, ai } = ctx
  const stock = createSupplierReturnStock(repo)

  /** Cantidad propuesta: la de la nota, sin pasar de lo que queda por devolver. */
  function capped(quantity: string, row: ReturnableLine, warnings: string[]) {
    const asked = toThousandths(/^\d+(\.\d+)?$/.test(quantity) ? quantity : '1')
    const left = toThousandths(row.available)
    if (asked > left) warnings.push(`La nota devuelve ${quantity} pero solo quedan ${row.available.replace(/\.?0+$/, '')} de esa entrada`)
    return fromThousandths(Math.min(asked, left))
  }

  return {
    /** Lo que se puede devolver de una entrada aplicada. */
    async returnableLines(actor: SessionUser, receiptId: string): Promise<ReturnableLine[]> {
      const row = await repo.getReceipt(actor.workshopId, receiptId)
      if (!row) throw notFound('Entrada')
      if (row.receipt.status !== 'applied') throw new BusinessError(409, 'Solo se devuelven piezas de entradas aplicadas')
      return stock.returnable(actor, [receiptId])
    },

    async receiptNumbers(actor: SessionUser, ids: string[]) {
      return repo.receiptNumbers(actor.workshopId, ids)
    },

    /** Entradas vigentes con esos folios fiscales (las que relaciona una nota de crédito). */
    async receiptsByCfdiUuids(actor: SessionUser, uuids: string[]) {
      return repo.receiptsByCfdiUuids(actor.workshopId, [...new Set(uuids.map((u) => u.toUpperCase()))])
    },

    /** Para cada concepto de la nota: devolución de qué pieza (y cuántas) o descuento. */
    async proposeReturns(
      actor: SessionUser,
      input: ProposeReturnsInput,
    ): Promise<{ returnable: ReturnableLine[]; lines: ReturnProposal[]; aiUnavailable: boolean }> {
      const returnable = (await stock.returnable(actor, input.receiptIds)).filter((r) => toThousandths(r.available) > 0)
      const discount = (): ReturnProposal => ({ kind: 'discount', receiptId: null, partId: null, quantity: null, matchedBy: null, warnings: [] })
      if (returnable.length === 0) return { returnable, lines: input.lines.map(discount), aiUnavailable: false }

      const codes = [...new Set(input.lines.flatMap((l) => (l.code ? [l.code] : [])))]
      const bySupplierCode = new Map(
        (await repo.partsBySupplierCode(actor.workshopId, input.supplierId, codes)).map((r) => [r.supplierCode.toUpperCase(), r.partId]),
      )
      const candidateFor = (code: string) => {
        const own = bySupplierCode.get(code.toUpperCase())
        if (own) {
          const row = returnable.find((r) => r.part.id === own)
          if (row) return { row, matchedBy: 'supplier_code' as const }
        }
        const key = partNumberKey(code)
        const row = key.length >= 3 ? returnable.find((r) => r.part.code.toUpperCase() === code.toUpperCase() || (r.part.partNumber && partNumberKey(r.part.partNumber) === key)) : undefined
        return row ? { row, matchedBy: 'part_number' as const } : null
      }

      const lines: (ReturnProposal | null)[] = input.lines.map((l) => {
        const found = l.code ? candidateFor(l.code) : null
        if (!found) return null
        const warnings: string[] = []
        return {
          kind: 'return',
          receiptId: found.row.receiptId,
          partId: found.row.part.id,
          quantity: capped(l.quantity, found.row, warnings),
          matchedBy: found.matchedBy,
          warnings,
        }
      })

      // Lo que el código no reconoció lo propone la IA, solo entre las piezas de las entradas.
      const pending = lines.flatMap((l, i) => (l ? [] : [i]))
      let aiUnavailable = false
      if (pending.length > 0) {
        try {
          const matches = await ai.matchReturns({
            lines: pending.map((i) => input.lines[i]!),
            candidates: returnable.map((r) => ({ code: r.part.code, partNumber: r.part.partNumber, name: r.part.name, available: r.available })),
          })
          pending.forEach((lineIndex, j) => {
            const m = matches[j]!
            const row = m.candidate !== null ? returnable[m.candidate] : undefined
            const warnings = [...m.warnings]
            lines[lineIndex] =
              m.kind === 'return'
                ? {
                    kind: 'return',
                    receiptId: row?.receiptId ?? null,
                    partId: row?.part.id ?? null,
                    quantity: row ? capped(input.lines[lineIndex]!.quantity, row, warnings) : null,
                    matchedBy: row ? 'ai' : null,
                    warnings,
                  }
                : { ...discount(), warnings }
          })
        } catch (error) {
          if (!(error instanceof BusinessError) || error.status !== 503) throw error
          aiUnavailable = true
        }
      }
      return { returnable, lines: lines.map((l) => l ?? discount()), aiUnavailable }
    },
  }
}

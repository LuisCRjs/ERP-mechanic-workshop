import type { SupplierCreditNoteRow } from '@erp/db'
import {
  type ApplyCreditNoteInput,
  type CreditNote,
  type CreditNoteInput,
  type CreditNoteMatch,
  type CreditNoteMatchInput,
  type CreditNoteSummary,
  formatCreditNoteNumber,
  fromHundredths,
  type PayableKind,
  type ReturnableLine,
  type SearchCreditNotesInput,
  toHundredths,
} from '@erp/shared'
import { BusinessError, notFound, uniqueViolation } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { UsersService } from '../users/service.ts'
import type { DocumentAllocation, SuppliersRepo } from './repo.ts'
import type { DocumentRef, PayablesLookup, SuppliersUnit } from './service.ts'

/** Tipo de entidad con que las notas de crédito se registran en la bitácora. */
export const CREDIT_NOTE_AUDIT_ENTITY = 'supplier_credit_note'

/** Almacén (módulo `inventory`) sobre la conexión de la transacción: saca y regresa las piezas devueltas. */
export type ReturnStock = {
  record: (
    actor: SessionUser,
    creditNoteId: string,
    supplierId: string,
    moves: { receiptId: string; partId: string; quantity: string; index: number }[],
  ) => Promise<void>
  reverse: (actor: SessionUser, creditNoteId: string) => Promise<void>
}

/** Lo que las notas consultan de entradas (inventario) y gastos. */
export type PurchasesLookup = {
  receiptsByCfdiUuids: (actor: SessionUser, uuids: string[]) => Promise<{ id: string; number: number; supplierId: string; status: string }[]>
  expensesByCfdiUuids: (actor: SessionUser, uuids: string[]) => Promise<{ id: string; number: number }[]>
  proposeReturns: (
    actor: SessionUser,
    input: { supplierId: string; receiptIds: string[]; lines: { code: string | null; description: string; quantity: string }[] },
  ) => Promise<{ returnable: ReturnableLine[]; lines: CreditNoteMatch['lines']; aiUnavailable: boolean }>
  parts: (actor: SessionUser, ids: string[]) => Promise<{ id: string; code: string; name: string }[]>
  receiptNumbers: (actor: SessionUser, ids: string[]) => Promise<{ id: string; number: number }[]>
}

type Settled = { settled: (key: string) => number }

type Deps = {
  repo: SuppliersRepo
  users: Pick<UsersService, 'getNames'>
  documents: PayablesLookup
  purchases: PurchasesLookup
  inTransaction: <T>(fn: (unit: SuppliersUnit) => Promise<T>) => Promise<T>
  settledBy: (workshopId: string, refs: DocumentRef[], conn?: SuppliersRepo) => Promise<Settled>
}

const refKey = (kind: PayableKind, id: string) => `${kind}:${id}`
const fieldError = (field: string, message: string, status: 400 | 409 = 400) => new BusinessError(status, message, { [field]: [message] })

function translateDuplicate(err: unknown): never {
  if (uniqueViolation(err) === 'supplier_credit_notes_workshop_id_cfdi_uuid_unique') {
    throw fieldError('cfdiUuid', 'Esa nota de crédito ya se registró', 409)
  }
  throw err
}

type AllocationInput = ApplyCreditNoteInput['allocations'][number]

/**
 * Notas de crédito del proveedor: restan lo que se le debe. Se abonan a sus
 * facturas a crédito y lo que no se abona queda a favor. Las devoluciones de
 * piezas salen del almacén en la misma transacción. No se editan: se cancelan.
 */
export function createCreditNotes({ repo, users, documents, purchases, inTransaction, settledBy }: Deps) {
  /** Lo abonado de cada nota, en centésimas. */
  async function appliedBy(workshopId: string, noteIds: string[], conn: SuppliersRepo = repo) {
    const map = new Map<string, number>()
    for (const a of await conn.listCreditAllocations(workshopId, noteIds)) {
      map.set(a.creditNoteId, (map.get(a.creditNoteId) ?? 0) + toHundredths(a.amount))
    }
    return map
  }

  const available = (row: SupplierCreditNoteRow, applied: number) => (row.cancelledAt ? 0 : toHundredths(row.total) - applied)

  async function toSummaries(actor: SessionUser, rows: SupplierCreditNoteRow[]): Promise<CreditNoteSummary[]> {
    const ids = rows.map((r) => r.id)
    const [applied, lines, suppliers] = await Promise.all([
      appliedBy(actor.workshopId, ids),
      repo.listCreditNoteLines(actor.workshopId, ids),
      repo.getMany(actor.workshopId, [...new Set(rows.map((r) => r.supplierId))]),
    ])
    const names = new Map(suppliers.map((s) => [s.id, s.name]))
    return rows.map((r) => {
      const own = lines.filter((l) => l.creditNoteId === r.id)
      const first = own[0]?.description ?? ''
      const a = applied.get(r.id) ?? 0
      return {
        id: r.id,
        number: r.number,
        supplier: { id: r.supplierId, name: names.get(r.supplierId) ?? '' },
        issuedOn: r.issuedOn,
        supplierInvoice: r.supplierInvoice,
        description: own.length > 1 ? `${first} y ${own.length - 1} más` : first,
        total: r.total,
        applied: fromHundredths(a),
        available: fromHundredths(available(r, a)),
        cancelled: r.cancelledAt !== null,
      }
    })
  }

  async function get(actor: SessionUser, id: string): Promise<CreditNote> {
    const row = await repo.getCreditNote(actor.workshopId, id)
    if (!row) throw notFound('Nota de crédito')
    const [[summary], lines, allocations] = await Promise.all([
      toSummaries(actor, [row]),
      repo.listCreditNoteLines(actor.workshopId, [id]),
      repo.listCreditAllocations(actor.workshopId, [id]),
    ])
    const refs = allocations.map((a) => (a.expenseId ? { kind: 'expense' as const, id: a.expenseId } : { kind: 'receipt' as const, id: a.receiptId! }))
    const [docs, parts, receipts, people] = await Promise.all([
      refs.length ? documents.creditDocuments(actor, { refs }) : Promise.resolve([]),
      purchases.parts(actor, lines.flatMap((l) => (l.partId ? [l.partId] : []))),
      purchases.receiptNumbers(actor, [...new Set(lines.flatMap((l) => (l.receiptId ? [l.receiptId] : [])))]),
      users.getNames(actor, [row.createdById, ...allocations.map((a) => a.createdById)]),
    ])
    const numbers = new Map(docs.map((d) => [refKey(d.kind, d.documentId), d.documentNumber]))
    const partById = new Map(parts.map((p) => [p.id, p]))
    const receiptById = new Map(receipts.map((r) => [r.id, r]))
    const name = (userId: string) => people.find((p) => p.id === userId)?.name ?? 'Usuario eliminado'
    return {
      ...summary!,
      cfdiUuid: row.cfdiUuid,
      notes: row.notes,
      subtotal: row.subtotal,
      tax: row.tax,
      lines: lines.map((l) => {
        const part = l.partId ? partById.get(l.partId) : undefined
        const receipt = l.receiptId ? receiptById.get(l.receiptId) : undefined
        return {
          kind: l.kind,
          description: l.description,
          amount: l.amount,
          part: part ? { id: part.id, code: part.code, name: part.name } : null,
          receipt: receipt ? { id: receipt.id, number: receipt.number } : null,
          quantity: l.quantity,
        }
      }),
      allocations: allocations.map((a, i) => ({
        kind: refs[i]!.kind,
        documentId: refs[i]!.id,
        documentNumber: numbers.get(refKey(refs[i]!.kind, refs[i]!.id)) ?? 0,
        amount: a.amount,
        createdBy: name(a.createdById),
        createdAt: a.createdAt,
      })),
      createdBy: { id: row.createdById, name: name(row.createdById) },
      createdAt: row.createdAt,
      cancelReason: row.cancelReason,
      cancelledAt: row.cancelledAt,
    }
  }

  /**
   * Abona `allocations` (las de importe > 0) a facturas del proveedor: cada una
   * debe ser suya, a crédito, y no pasar de su saldo; entre todas, no pasar de
   * lo que queda de la nota. Los errores llevan el índice que mandó el formulario.
   */
  async function allocate(actor: SessionUser, unit: SuppliersUnit, supplierId: string, creditNoteId: string, left: number, allocations: AllocationInput[]) {
    const used = allocations.map((a, i) => ({ ...a, i })).filter((a) => toHundredths(a.amount) > 0)
    if (used.length === 0) return 0
    const refs = used.map((a) => ({ kind: a.kind, id: a.documentId }))
    const keys = refs.map((r) => refKey(r.kind, r.id))
    if (new Set(keys).size !== keys.length) throw fieldError('allocations', 'Una factura aparece dos veces')
    const docs = new Map((await documents.creditDocuments(actor, { refs })).map((d) => [refKey(d.kind, d.documentId), d]))
    const settled = await settledBy(actor.workshopId, refs, unit.repo)
    used.forEach(({ i, ...a }) => {
      const key = refKey(a.kind, a.documentId)
      const d = docs.get(key)
      if (!d || d.supplierId !== supplierId) throw fieldError(`allocations.${i}.amount`, 'La factura no es de este proveedor o no es a crédito')
      const balance = toHundredths(d.total) - settled.settled(key)
      if (toHundredths(a.amount) > balance) throw fieldError(`allocations.${i}.amount`, `Excede el saldo de la factura (${fromHundredths(balance)})`)
    })
    const sum = used.reduce((s, a) => s + toHundredths(a.amount), 0)
    if (sum > left) throw fieldError('allocations', `Lo abonado pasa de lo que queda de la nota (${fromHundredths(left)})`)
    const rows: DocumentAllocation[] = used.map(({ kind, documentId, amount }) =>
      kind === 'expense' ? { expenseId: documentId, amount } : { receiptId: documentId, amount },
    )
    await unit.repo.insertCreditAllocations(actor.workshopId, creditNoteId, actor.id, rows)
    return sum
  }

  async function lockSupplier(actor: SessionUser, unit: SuppliersUnit, supplierId: string) {
    const supplier = await unit.repo.get(actor.workshopId, supplierId, { lock: true })
    if (!supplier) throw fieldError('supplierId', 'Proveedor no encontrado')
    return supplier
  }

  return {
    /** Saldo a favor por proveedor (notas vigentes sin abonar), en centésimas. */
    async availableBySupplier(actor: SessionUser, supplierId?: string) {
      const rows = (await repo.listCreditNotes(actor.workshopId, { supplierId })).filter((r) => !r.cancelledAt)
      const applied = await appliedBy(actor.workshopId, rows.map((r) => r.id))
      const map = new Map<string, number>()
      for (const r of rows) {
        const left = available(r, applied.get(r.id) ?? 0)
        if (left > 0) map.set(r.supplierId, (map.get(r.supplierId) ?? 0) + left)
      }
      return map
    },

    api: {
      async searchCreditNotes(actor: SessionUser, { supplierId, open }: SearchCreditNotesInput): Promise<CreditNoteSummary[]> {
        const items = await toSummaries(actor, await repo.listCreditNotes(actor.workshopId, { supplierId }))
        return open ? items.filter((n) => toHundredths(n.available) > 0) : items
      },

      getCreditNote: get,

      /**
       * Registra la nota: las devoluciones salen del almacén y se abona a las
       * facturas indicadas; lo demás queda a favor. Todo en una transacción, con
       * el proveedor bloqueado (como los pagos) para no abonar dos veces el mismo saldo.
       */
      async createCreditNote(actor: SessionUser, input: CreditNoteInput) {
        const subtotal = input.lines.reduce((s, l) => s + toHundredths(l.amount), 0)
        const total = subtotal + toHundredths(input.tax)
        const id = await inTransaction(async (unit) => {
          const supplier = await lockSupplier(actor, unit, input.supplierId)
          const number = await unit.repo.nextCreditNoteNumber(actor.workshopId)
          const row = await unit.repo
            .insertCreditNote(actor.workshopId, {
              number,
              supplierId: supplier.id,
              issuedOn: input.issuedOn,
              supplierInvoice: input.supplierInvoice,
              cfdiUuid: input.cfdiUuid ?? null,
              subtotal: fromHundredths(subtotal),
              tax: input.tax,
              total: fromHundredths(total),
              notes: input.notes,
              createdById: actor.id,
              lines: input.lines,
            })
            .catch(translateDuplicate)
          const moves = input.lines.flatMap((l, index) =>
            l.kind === 'return' ? [{ receiptId: l.receiptId, partId: l.partId, quantity: l.quantity, index }] : [],
          )
          await unit.returns.record(actor, row.id, supplier.id, moves)
          const applied = await allocate(actor, unit, supplier.id, row.id, total, input.allocations)
          await unit.audit.record(actor, {
            entityType: CREDIT_NOTE_AUDIT_ENTITY,
            entityId: row.id,
            action: 'created',
            data: { number: formatCreditNoteNumber(number), total: row.total, applied: fromHundredths(applied), returnedLines: moves.length },
          })
          return row.id
        })
        return get(actor, id)
      },

      /** Abona lo que queda a favor de la nota a otras facturas del proveedor. */
      async applyCreditNote(actor: SessionUser, id: string, input: ApplyCreditNoteInput) {
        await inTransaction(async (unit) => {
          const before = await unit.repo.getCreditNote(actor.workshopId, id)
          if (!before) throw notFound('Nota de crédito')
          await lockSupplier(actor, unit, before.supplierId)
          const row = (await unit.repo.getCreditNote(actor.workshopId, id, { lock: true }))!
          if (row.cancelledAt) throw new BusinessError(409, 'La nota de crédito está cancelada')
          const left = available(row, (await appliedBy(actor.workshopId, [id], unit.repo)).get(id) ?? 0)
          const applied = await allocate(actor, unit, row.supplierId, id, left, input.allocations)
          await unit.audit.record(actor, { entityType: CREDIT_NOTE_AUDIT_ENTITY, entityId: id, action: 'applied', data: { amount: fromHundredths(applied) } })
        })
        return get(actor, id)
      },

      /**
       * Cancela la nota (solo Administrador, con motivo): sus abonos dejan de
       * contar (las facturas recuperan el saldo) y las piezas devueltas regresan al almacén.
       */
      async cancelCreditNote(actor: SessionUser, id: string, reason: string) {
        await inTransaction(async (unit) => {
          const before = await unit.repo.getCreditNote(actor.workshopId, id)
          if (!before) throw notFound('Nota de crédito')
          await lockSupplier(actor, unit, before.supplierId)
          const row = (await unit.repo.getCreditNote(actor.workshopId, id, { lock: true }))!
          if (row.cancelledAt) throw new BusinessError(409, 'La nota de crédito ya está cancelada')
          await unit.returns.reverse(actor, id)
          await unit.repo.cancelCreditNote(actor.workshopId, id, { cancelledById: actor.id, cancelReason: reason })
          await unit.audit.record(actor, { entityType: CREDIT_NOTE_AUDIT_ENTITY, entityId: id, action: 'cancelled', data: { reason } })
        })
        return get(actor, id)
      },

      /**
       * Reconoce la nota desde su XML o PDF: proveedor por RFC, si ya se
       * registró, qué facturas relaciona y, por concepto, si devuelve una pieza
       * de esas entradas (por clave, número de parte o propuesta de la IA) o es descuento.
       */
      async matchCreditNote(actor: SessionUser, input: CreditNoteMatchInput): Promise<CreditNoteMatch> {
        const supplier = await repo.findByRfc(actor.workshopId, input.issuerRfc)
        const duplicate = input.uuid ? await repo.creditNoteByCfdiUuid(actor.workshopId, input.uuid) : null
        const [receipts, expenses] = await Promise.all([
          purchases.receiptsByCfdiUuids(actor, input.relatedUuids),
          purchases.expensesByCfdiUuids(actor, input.relatedUuids),
        ])
        const ownReceipts = receipts.filter((r) => !supplier || r.supplierId === supplier.id)
        const related = [
          ...ownReceipts.map((r) => ({ kind: 'receipt' as const, documentId: r.id, documentNumber: r.number })),
          ...expenses.map((e) => ({ kind: 'expense' as const, documentId: e.id, documentNumber: e.number })),
        ]
        const proposal = supplier
          ? await purchases.proposeReturns(actor, {
              supplierId: supplier.id,
              receiptIds: ownReceipts.filter((r) => r.status === 'applied').map((r) => r.id),
              lines: input.lines,
            })
          : {
              returnable: [],
              lines: input.lines.map(() => ({ kind: 'discount' as const, receiptId: null, partId: null, quantity: null, matchedBy: null, warnings: [] })),
              aiUnavailable: false,
            }
        return {
          supplier: supplier && { id: supplier.id, name: supplier.name, active: supplier.active },
          duplicate,
          related,
          ...proposal,
        }
      },
    },
  }
}

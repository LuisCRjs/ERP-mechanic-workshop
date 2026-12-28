import type { ExpenseRow } from '@erp/db'
import {
  type Expense,
  type ExpenseInput,
  type ExpenseList,
  EXPENSES_PER_PAGE,
  type ExpenseSummary,
  formatExpenseNumber,
  fromHundredths,
  parseExpenseNumber,
  type SearchExpensesInput,
  toHundredths,
} from '@erp/shared'
import { BusinessError, notFound, uniqueViolation } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { CreditSource, DocumentDebt } from '../suppliers/debt.ts'
import type { UsersService } from '../users/service.ts'
import type { ExpenseData, ExpensesRepo } from './repo.ts'

/** Tipo de entidad con que los gastos se registran en la bitácora. */
export const EXPENSE_AUDIT_ENTITY = 'expense'

/** Servicios ligados a una misma conexión: el gasto y su bitácora se guardan juntos. */
export type ExpensesUnit = { repo: ExpensesRepo; audit: AuditService }

/** Además, lo que se debe por el gasto (módulo `suppliers`). */
export type ExpensesTx = ExpensesUnit & { debt: DocumentDebt }

/** Lo que este módulo consulta de los proveedores (módulo `suppliers`). */
export type SupplierLookup = {
  get: (actor: SessionUser, id: string) => Promise<{ id: string; name: string; active: boolean } | null>
  names: (actor: SessionUser, ids: string[]) => Promise<{ id: string; name: string }[]>
  /** Lo abonado al gasto en pagos vigentes ("0.00" si nada). */
  paidFor: (actor: SessionUser, expenseId: string) => Promise<string>
}

type Deps = ExpensesUnit & {
  users: Pick<UsersService, 'getNames'>
  suppliers: SupplierLookup
  inTransaction: <T>(fn: (unit: ExpensesTx) => Promise<T>) => Promise<T>
}

const fieldError = (field: string, message: string, status: 400 | 409 = 400) =>
  new BusinessError(status, message, { [field]: [message] })

function translateDuplicate(err: unknown): never {
  if (uniqueViolation(err) === 'expenses_workshop_id_cfdi_uuid_unique') {
    throw fieldError('cfdiUuid', 'Esa factura ya se registró como gasto', 409)
  }
  throw err
}

/** Datos a guardar: subtotal = suma de conceptos; total = subtotal + IVA. */
function toData(input: ExpenseInput): ExpenseData {
  const subtotal = input.lines.reduce((s, l) => s + toHundredths(l.amount), 0)
  return {
    supplierId: input.supplierId,
    spentOn: input.spentOn,
    category: input.category,
    supplierInvoice: input.supplierInvoice,
    paymentTerms: input.paymentTerms,
    dueOn: input.dueOn,
    subtotal: fromHundredths(subtotal),
    tax: input.tax,
    total: fromHundredths(subtotal + toHundredths(input.tax)),
    cfdiUuid: input.cfdiUuid ?? null,
    notes: input.notes,
    lines: input.lines,
  }
}

export function createExpensesService({ repo, audit, users, suppliers, inTransaction }: Deps) {
  async function supplierNames(actor: SessionUser, ids: string[]) {
    return new Map((await suppliers.names(actor, [...new Set(ids)])).map((s) => [s.id, s.name]))
  }

  async function toSummaries(actor: SessionUser, rows: ExpenseRow[]): Promise<ExpenseSummary[]> {
    const [names, lines] = await Promise.all([
      supplierNames(actor, rows.map((r) => r.supplierId)),
      repo.listLines(actor.workshopId, rows.map((r) => r.id)),
    ])
    return rows.map((r) => {
      const own = lines.filter((l) => l.expenseId === r.id)
      const first = own[0]?.description ?? ''
      return {
        id: r.id,
        number: r.number,
        supplier: { id: r.supplierId, name: names.get(r.supplierId) ?? '' },
        spentOn: r.spentOn,
        category: r.category,
        description: own.length > 1 ? `${first} y ${own.length - 1} más` : first,
        supplierInvoice: r.supplierInvoice,
        paymentTerms: r.paymentTerms,
        dueOn: r.dueOn,
        total: r.total,
        cancelled: r.cancelledAt !== null,
      }
    })
  }

  async function get(actor: SessionUser, id: string): Promise<Expense> {
    const row = await repo.get(actor.workshopId, id)
    if (!row) throw notFound('Gasto')
    const [[summary], lines, paid, people] = await Promise.all([
      toSummaries(actor, [row]),
      repo.listLines(actor.workshopId, [id]),
      row.paymentTerms === 'credit' ? suppliers.paidFor(actor, id) : Promise.resolve('0.00'),
      users.getNames(actor, [row.createdById]),
    ])
    return {
      ...summary!,
      cfdiUuid: row.cfdiUuid,
      notes: row.notes,
      lines: lines.map((l) => ({ description: l.description, amount: l.amount })),
      subtotal: row.subtotal,
      tax: row.tax,
      paid,
      cancelReason: row.cancelReason,
      cancelledAt: row.cancelledAt,
      createdBy: { id: row.createdById, name: people.find((p) => p.id === row.createdById)?.name ?? '' },
      createdAt: row.createdAt,
    }
  }

  async function checkSupplier(actor: SessionUser, supplierId: string) {
    const supplier = await suppliers.get(actor, supplierId)
    if (!supplier) throw fieldError('supplierId', 'Proveedor no encontrado')
    if (!supplier.active) throw fieldError('supplierId', 'El proveedor está inactivo')
  }

  /**
   * Bloquea el gasto para editarlo o cancelarlo. Con pagos no se puede: primero
   * se cancelan los pagos. Antes se bloquea la deuda con el proveedor, para que
   * nadie le abone mientras tanto.
   */
  async function lockUnpaid(actor: SessionUser, unit: ExpensesTx, id: string, { what, cancelled }: { what: string; cancelled: string }) {
    const found = await unit.repo.get(actor.workshopId, id)
    if (!found) throw notFound('Gasto')
    const settled = await unit.debt.lockSettled(actor, found.supplierId, 'expense', id)
    const row = (await unit.repo.get(actor.workshopId, id, { lock: true }))!
    if (row.cancelledAt) throw new BusinessError(409, cancelled)
    // Lo bloqueado fue la deuda con el proveedor anterior.
    if (row.supplierId !== found.supplierId) throw new BusinessError(409, 'Alguien más cambió el gasto: revísalo y vuelve a intentar')
    if (settled) throw new BusinessError(409, `El gasto tiene pagos: cancélalos antes de ${what}`)
    return row
  }

  return {
    async search(actor: SessionUser, input: SearchExpensesInput): Promise<ExpenseList> {
      const { month, category, supplierId, q, page = 1 } = input
      const filters = { month, category, supplierId, q, number: q ? parseExpenseNumber(q) : null }
      const perPage = EXPENSES_PER_PAGE
      const [{ items, total }, byCategory] = await Promise.all([
        repo.search(actor.workshopId, { ...filters, limit: perPage, offset: (page - 1) * perPage }),
        repo.summary(actor.workshopId, filters),
      ])
      byCategory.sort((a, b) => toHundredths(b.total) - toHundredths(a.total))
      return {
        items: await toSummaries(actor, items),
        total,
        page,
        perPage,
        summary: {
          total: fromHundredths(byCategory.reduce((s, c) => s + toHundredths(c.total), 0)),
          byCategory: byCategory.map((c) => ({ category: c.category, total: c.total, count: c.count })),
        },
      }
    },

    get,

    /** Gasto vigente con ese folio fiscal (para no registrar dos veces la misma factura). */
    async byCfdiUuid(actor: SessionUser, uuid: string) {
      return repo.byCfdiUuid(actor.workshopId, uuid.toUpperCase())
    },

    async create(actor: SessionUser, input: ExpenseInput) {
      await checkSupplier(actor, input.supplierId)
      const id = await inTransaction(async (unit) => {
        const number = await unit.repo.nextNumber(actor.workshopId)
        const row = await unit.repo
          .insert(actor.workshopId, { ...toData(input), number, createdById: actor.id })
          .catch(translateDuplicate)
        await unit.audit.record(actor, {
          entityType: EXPENSE_AUDIT_ENTITY,
          entityId: row.id,
          action: 'created',
          data: { number: formatExpenseNumber(number), total: row.total },
        })
        return row.id
      })
      return get(actor, id)
    },

    async update(actor: SessionUser, id: string, input: ExpenseInput) {
      await checkSupplier(actor, input.supplierId)
      await inTransaction(async (unit) => {
        const row = await lockUnpaid(actor, unit, id, { what: 'editarlo', cancelled: 'El gasto está cancelado' })
        const data = toData(input)
        await unit.repo.update(actor.workshopId, id, data).catch(translateDuplicate)
        await unit.audit.record(actor, {
          entityType: EXPENSE_AUDIT_ENTITY,
          entityId: id,
          action: 'updated',
          data: { total: { from: row.total, to: data.total } },
        })
      })
      return get(actor, id)
    },

    /** Cancela el gasto (solo Administrador, con motivo). Si tiene pagos, no. */
    async cancel(actor: SessionUser, id: string, reason: string) {
      await inTransaction(async (unit) => {
        await lockUnpaid(actor, unit, id, { what: 'cancelarlo', cancelled: 'El gasto ya está cancelado' })
        await unit.repo.cancel(actor.workshopId, id, { cancelledById: actor.id, cancelReason: reason })
        await unit.audit.record(actor, { entityType: EXPENSE_AUDIT_ENTITY, entityId: id, action: 'cancelled', data: { reason } })
      })
      return get(actor, id)
    },
  }
}

/** Facturas por pagar de este módulo (para `suppliers`): gastos a crédito vigentes. */
export const createCreditExpenses =
  (repo: ExpensesRepo): CreditSource =>
  async (actor, opts) =>
    (await repo.creditExpenses(actor.workshopId, opts)).map((r) => ({
      kind: 'expense',
      documentId: r.id,
      documentNumber: r.number,
      supplierId: r.supplierId,
      supplierInvoice: r.supplierInvoice,
      date: r.spentOn,
      dueOn: r.dueOn!,
      total: r.total,
    }))

export type ExpensesService = ReturnType<typeof createExpensesService>

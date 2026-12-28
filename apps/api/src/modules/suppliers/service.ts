import type { SupplierRow } from '@erp/db'
import {
  fromHundredths,
  type Payable,
  type PayableKind,
  type SearchPayablesInput,
  type SearchSuppliersInput,
  type Supplier,
  type SupplierInput,
  type SupplierPayment,
  type SupplierPaymentInput,
  SUPPLIERS_PER_PAGE,
  toHundredths,
  can,
} from '@erp/shared'
import { mexicoToday } from '../../lib/dates.ts'
import { BusinessError, notFound, uniqueViolation } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { UsersService } from '../users/service.ts'
import { refKey, type SupplierDebt } from './debt.ts'
import { createCreditNotes, type PurchasesLookup, type ReturnStock } from './credit-notes.ts'
import type { SuppliersRepo } from './repo.ts'

/** Tipo de entidad con que los proveedores se registran en la bitácora. */
export const SUPPLIER_AUDIT_ENTITY = 'supplier'

/**
 * Servicios ligados a una misma conexión: el pago (o la nota de crédito), su
 * bitácora y la devolución de piezas al almacén se guardan juntos.
 */
export type SuppliersUnit = { repo: SuppliersRepo; audit: AuditService; returns: ReturnStock; debt: SupplierDebt }

/** Por proveedor, en centésimas: lo que se debe, lo vencido y el saldo a favor. */
type Balance = { balance: number; overdue: number; credit: number }

type Deps = SuppliersUnit & {
  users: Pick<UsersService, 'getNames'>
  /** Entradas, gastos y almacén, para las notas de crédito. */
  purchases: PurchasesLookup
  inTransaction: <T>(fn: (unit: SuppliersUnit) => Promise<T>) => Promise<T>
  /** Fecha de hoy (AAAA-MM-DD) en la zona del taller; se inyecta para probar vencimientos. */
  today?: () => string
}

const fieldError = (field: string, message: string, status: 400 | 409 = 400) =>
  new BusinessError(status, message, { [field]: [message] })

function translateDuplicate(err: unknown): never {
  const constraint = uniqueViolation(err)
  if (constraint === 'suppliers_workshop_id_name_unique') throw fieldError('name', 'Ya existe un proveedor con ese nombre', 409)
  if (constraint === 'suppliers_workshop_id_rfc_unique') throw fieldError('rfc', 'Ya existe un proveedor con ese RFC', 409)
  throw err
}

export function createSuppliersService({ repo, audit, returns, debt, users, purchases, inTransaction, today = mexicoToday }: Deps) {
  /** Facturas con lo pagado, lo que restan las notas y el saldo (todas o solo las que deben). */
  async function payables(actor: SessionUser, { supplierId, open = true }: SearchPayablesInput = {}): Promise<Payable[]> {
    const docs = await debt.creditDocuments(actor, { supplierId })
    const settled = await debt.settledBy(actor.workshopId, docs.map((d) => ({ kind: d.kind, id: d.documentId })))
    const names = new Map(
      (await repo.getMany(actor.workshopId, [...new Set(docs.map((d) => d.supplierId))])).map((s) => [s.id, s.name]),
    )
    const now = today()
    return docs
      .map((d) => {
        const key = refKey(d.kind, d.documentId)
        const balance = toHundredths(d.total) - settled.settled(key)
        return {
          kind: d.kind,
          documentId: d.documentId,
          documentNumber: d.documentNumber,
          supplier: { id: d.supplierId, name: names.get(d.supplierId) ?? '' },
          supplierInvoice: d.supplierInvoice,
          date: d.date,
          dueOn: d.dueOn,
          total: d.total,
          paid: fromHundredths(settled.paid(key)),
          credited: fromHundredths(settled.credited(key)),
          balance: fromHundredths(balance),
          overdue: balance > 0 && d.dueOn < now,
        }
      })
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.documentNumber - b.documentNumber)
      .filter((x) => !open || toHundredths(x.balance) > 0)
  }

  const creditNotes = createCreditNotes({ repo, users, debt, purchases, inTransaction })

  /** Saldo, vencido y saldo a favor (notas de crédito sin abonar) por proveedor. */
  async function balances(actor: SessionUser, supplierId?: string) {
    const map = new Map<string, Balance>()
    const entry = (id: string) => map.get(id) ?? map.set(id, { balance: 0, overdue: 0, credit: 0 }).get(id)!
    const [open, favor] = await Promise.all([payables(actor, { supplierId }), creditNotes.availableBySupplier(actor, supplierId)])
    for (const p of open) {
      const b = entry(p.supplier.id)
      b.balance += toHundredths(p.balance)
      if (p.overdue) b.overdue += toHundredths(p.balance)
    }
    for (const [id, credit] of favor) entry(id).credit += credit
    return map
  }

  function toSupplier(r: SupplierRow, balance: Balance | undefined, show: boolean): Supplier {
    return {
      id: r.id,
      name: r.name,
      legalName: r.legalName,
      rfc: r.rfc,
      phone: r.phone,
      email: r.email,
      contactName: r.contactName,
      creditDays: r.creditDays,
      notes: r.notes,
      active: r.active,
      isCounter: r.isCounter,
      balance: show ? fromHundredths(balance?.balance ?? 0) : null,
      overdue: show ? fromHundredths(balance?.overdue ?? 0) : null,
      credit: show ? fromHundredths(balance?.credit ?? 0) : null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }
  }

  async function getRow(actor: SessionUser, id: string) {
    const row = await repo.get(actor.workshopId, id)
    if (!row) throw notFound('Proveedor')
    return row
  }

  async function get(actor: SessionUser, id: string) {
    const row = await getRow(actor, id)
    const show = can(actor.role, 'prices.see')
    return toSupplier(row, show ? (await balances(actor, id)).get(id) : undefined, show)
  }

  /** "Mostrador" no se renombra ni se desactiva: es el proveedor de las compras sueltas. */
  function checkCounter(row: SupplierRow, data: SupplierInput) {
    if (row.isCounter && (data.name !== row.name || !data.active)) {
      throw fieldError('name', 'El proveedor Mostrador no se renombra ni se desactiva')
    }
  }

  async function toPayments(actor: SessionUser, rows: Awaited<ReturnType<SuppliersRepo['listPayments']>>): Promise<SupplierPayment[]> {
    const allocations = await repo.listAllocations(actor.workshopId, rows.map((r) => r.id))
    const refs = allocations.map((a) => (a.expenseId ? { kind: 'expense' as const, id: a.expenseId } : { kind: 'receipt' as const, id: a.receiptId! }))
    const numbers = new Map((await debt.creditDocuments(actor, { refs })).map((d) => [refKey(d.kind, d.documentId), d.documentNumber]))
    const names = new Map((await users.getNames(actor, rows.map((r) => r.createdById))).map((u) => [u.id, u.name]))
    return rows.map((r) => ({
      id: r.id,
      supplierId: r.supplierId,
      paidOn: r.paidOn,
      method: r.method,
      reference: r.reference,
      notes: r.notes,
      amount: r.amount,
      allocations: allocations
        .filter((a) => a.paymentId === r.id)
        .map((a) => {
          const kind = a.expenseId ? ('expense' as const) : ('receipt' as const)
          const documentId = (a.expenseId ?? a.receiptId)!
          return { kind, documentId, documentNumber: numbers.get(refKey(kind, documentId)) ?? 0, amount: a.amount }
        }),
      createdBy: { id: r.createdById, name: names.get(r.createdById) ?? 'Usuario eliminado' },
      createdAt: r.createdAt,
      cancelled: r.cancelledAt !== null,
      cancelReason: r.cancelReason,
      cancelledAt: r.cancelledAt,
    }))
  }

  return {
    async search(actor: SessionUser, { q, page = 1, active = true, withBalance }: SearchSuppliersInput) {
      const show = can(actor.role, 'prices.see')
      const bal = show ? await balances(actor) : new Map()
      const ids = withBalance && show ? [...bal.entries()].filter(([, b]) => b.balance > 0).map(([id]) => id) : undefined
      const perPage = SUPPLIERS_PER_PAGE
      const { items, total } = await repo.search(actor.workshopId, { q: q || undefined, active, ids, limit: perPage, offset: (page - 1) * perPage })
      return { items: items.map((r) => toSupplier(r, bal.get(r.id), show)), total, page, perPage }
    },

    get,

    async create(actor: SessionUser, data: SupplierInput) {
      return inTransaction(async (unit) => {
        const row = await unit.repo.create(actor.workshopId, data).catch(translateDuplicate)
        await unit.audit.record(actor, { entityType: SUPPLIER_AUDIT_ENTITY, entityId: row.id, action: 'created', data: {} })
        return toSupplier(row, undefined, can(actor.role, 'prices.see'))
      })
    },

    async update(actor: SessionUser, id: string, data: SupplierInput) {
      await inTransaction(async (unit) => {
        const before = await unit.repo.get(actor.workshopId, id, { lock: true })
        if (!before) throw notFound('Proveedor')
        checkCounter(before, data)
        await unit.repo.update(actor.workshopId, id, data).catch(translateDuplicate)
        await unit.audit.record(actor, { entityType: SUPPLIER_AUDIT_ENTITY, entityId: id, action: 'updated', data: {} })
      })
      return get(actor, id)
    },

    // ── Para otros módulos ──────────────────────────────────────────────────

    async lookup(actor: SessionUser, id: string) {
      const row = await repo.get(actor.workshopId, id)
      return row && { id: row.id, name: row.name, active: row.active, creditDays: row.creditDays, rfc: row.rfc }
    },

    /** Nombre y teléfono, para pedirles piezas. */
    async contacts(actor: SessionUser, ids: string[]) {
      const rows = await repo.getMany(actor.workshopId, [...new Set(ids)])
      return rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, active: r.active }))
    },

    async names(actor: SessionUser, ids: string[]) {
      return (await repo.getMany(actor.workshopId, [...new Set(ids)])).map((r) => ({ id: r.id, name: r.name }))
    },

    async searchIds(actor: SessionUser, q: string) {
      return repo.searchIds(actor.workshopId, q, 500)
    },

    async findByRfc(actor: SessionUser, rfc: string) {
      return repo.findByRfc(actor.workshopId, rfc)
    },

    /** Lo abonado a una entrada o un gasto en pagos y notas de crédito vigentes ("0.00" si nada). */
    paidFor: debt.paidFor,

    // ── Cuentas por pagar ───────────────────────────────────────────────────

    payables,

    ...creditNotes.api,

    async payments(actor: SessionUser, supplierId: string) {
      await getRow(actor, supplierId)
      return toPayments(actor, await repo.listPayments(actor.workshopId, supplierId))
    },

    /**
     * Registra un pago repartido entre facturas del proveedor, con él bloqueado:
     * dos pagos simultáneos no cubren dos veces el mismo saldo (ver `debt.ts`).
     */
    async createPayment(actor: SessionUser, input: SupplierPaymentInput) {
      const id = await inTransaction(async (unit) => {
        const supplier = await unit.debt.lockSupplier(actor, input.supplierId)
        const { sum, rows } = await unit.debt.allocate(actor, supplier.id, input.allocations)
        const amount = fromHundredths(sum)
        const row = await unit.repo.insertPayment(actor.workshopId, {
          supplierId: supplier.id,
          paidOn: input.paidOn,
          method: input.method,
          reference: input.reference,
          notes: input.notes,
          amount,
          createdById: actor.id,
          allocations: rows,
        })
        await unit.audit.record(actor, {
          entityType: SUPPLIER_AUDIT_ENTITY,
          entityId: supplier.id,
          action: 'payment_created',
          data: { paymentId: row.id, amount },
        })
        return row.id
      })
      const [payment] = await toPayments(actor, [(await repo.getPayment(actor.workshopId, id))!])
      return payment!
    },

    /** Cancela un pago (solo Administrador): sus abonos dejan de contar y las facturas recuperan su saldo. */
    async cancelPayment(actor: SessionUser, id: string, reason: string) {
      await inTransaction(async (unit) => {
        const row = await unit.repo.getPayment(actor.workshopId, id, { lock: true })
        if (!row) throw notFound('Pago')
        if (row.cancelledAt) throw new BusinessError(409, 'El pago ya está cancelado')
        await unit.repo.cancelPayment(actor.workshopId, id, { cancelledById: actor.id, cancelReason: reason })
        await unit.audit.record(actor, {
          entityType: SUPPLIER_AUDIT_ENTITY,
          entityId: row.supplierId,
          action: 'payment_cancelled',
          data: { paymentId: id, amount: row.amount, reason },
        })
      })
      const [payment] = await toPayments(actor, [(await repo.getPayment(actor.workshopId, id))!])
      return payment!
    },
  }
}

export type SuppliersService = ReturnType<typeof createSuppliersService>

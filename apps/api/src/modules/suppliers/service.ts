import type { SupplierRow } from '@erp/db'
import {
  canSeePrices,
  fromHundredths,
  type Payable,
  type SearchPayablesInput,
  type SearchSuppliersInput,
  type Supplier,
  type SupplierInput,
  type SupplierPayment,
  type SupplierPaymentInput,
  SUPPLIERS_PER_PAGE,
  toHundredths,
} from '@erp/shared'
import { BusinessError, notFound, uniqueViolation } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { CreditReceipt } from '../inventory/service.ts'
import type { UsersService } from '../users/service.ts'
import type { SuppliersRepo } from './repo.ts'

/** Tipo de entidad con que los proveedores se registran en la bitácora. */
export const SUPPLIER_AUDIT_ENTITY = 'supplier'

/** Servicios ligados a una misma conexión: el pago y su bitácora se guardan juntos. */
export type SuppliersUnit = { repo: SuppliersRepo; audit: AuditService }

/** Lo que este módulo consulta de las compras (entradas, módulo `inventory`). */
export type PurchasesLookup = {
  creditReceipts: (actor: SessionUser, opts: { supplierId?: string; ids?: string[] }) => Promise<CreditReceipt[]>
}

type Deps = SuppliersUnit & {
  users: Pick<UsersService, 'getNames'>
  purchases: PurchasesLookup
  inTransaction: <T>(fn: (unit: SuppliersUnit) => Promise<T>) => Promise<T>
  /** Fecha de hoy (AAAA-MM-DD) en la zona del taller; se inyecta para probar vencimientos. */
  today?: () => string
}

const fieldError = (field: string, message: string, status: 400 | 409 = 400) =>
  new BusinessError(status, message, { [field]: [message] })

/** Fecha local de México: los vencimientos se cuentan por día del taller. */
const mexicoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())

function translateDuplicate(err: unknown): never {
  const constraint = uniqueViolation(err)
  if (constraint === 'suppliers_workshop_id_name_unique') throw fieldError('name', 'Ya existe un proveedor con ese nombre', 409)
  if (constraint === 'suppliers_workshop_id_rfc_unique') throw fieldError('rfc', 'Ya existe un proveedor con ese RFC', 409)
  throw err
}

export function createSuppliersService({ repo, audit, users, purchases, inTransaction, today = mexicoToday }: Deps) {
  /** Facturas con lo pagado y el saldo (todas o solo las que deben). */
  async function payables(actor: SessionUser, { supplierId, open = true }: SearchPayablesInput = {}): Promise<Payable[]> {
    const receipts = await purchases.creditReceipts(actor, { supplierId })
    const paid = await repo.paidByReceipt(actor.workshopId, receipts.map((r) => r.receiptId))
    const names = new Map(
      (await repo.getMany(actor.workshopId, [...new Set(receipts.map((r) => r.supplierId))])).map((s) => [s.id, s.name]),
    )
    const now = today()
    return receipts
      .map((r) => {
        const p = toHundredths(paid.get(r.receiptId) ?? '0')
        const balance = toHundredths(r.total) - p
        return {
          receiptId: r.receiptId,
          receiptNumber: r.receiptNumber,
          supplier: { id: r.supplierId, name: names.get(r.supplierId) ?? '' },
          supplierInvoice: r.supplierInvoice,
          receivedOn: r.receivedOn,
          dueOn: r.dueOn,
          total: r.total,
          paid: fromHundredths(p),
          balance: fromHundredths(balance),
          overdue: balance > 0 && r.dueOn < now,
        }
      })
      .filter((x) => !open || toHundredths(x.balance) > 0)
  }

  /** Saldo y vencido por proveedor. */
  async function balances(actor: SessionUser) {
    const map = new Map<string, { balance: number; overdue: number }>()
    for (const p of await payables(actor)) {
      const b = map.get(p.supplier.id) ?? { balance: 0, overdue: 0 }
      b.balance += toHundredths(p.balance)
      if (p.overdue) b.overdue += toHundredths(p.balance)
      map.set(p.supplier.id, b)
    }
    return map
  }

  function toSupplier(r: SupplierRow, balance: { balance: number; overdue: number } | undefined, show: boolean): Supplier {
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
    return toSupplier(row, (await balances(actor)).get(id), canSeePrices(actor.role))
  }

  /** "Mostrador" no se renombra ni se desactiva: es el proveedor de las compras sueltas. */
  function checkCounter(row: SupplierRow, data: SupplierInput) {
    if (row.isCounter && (data.name !== row.name || !data.active)) {
      throw fieldError('name', 'El proveedor Mostrador no se renombra ni se desactiva')
    }
  }

  async function toPayments(actor: SessionUser, rows: Awaited<ReturnType<SuppliersRepo['listPayments']>>): Promise<SupplierPayment[]> {
    const allocations = await repo.listAllocations(actor.workshopId, rows.map((r) => r.id))
    const receipts = new Map(
      (await purchases.creditReceipts(actor, { ids: [...new Set(allocations.map((a) => a.receiptId))] })).map((r) => [r.receiptId, r]),
    )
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
        .map((a) => ({ receiptId: a.receiptId, receiptNumber: receipts.get(a.receiptId)?.receiptNumber ?? 0, amount: a.amount })),
      createdBy: { id: r.createdById, name: names.get(r.createdById) ?? 'Usuario eliminado' },
      createdAt: r.createdAt,
      cancelled: r.cancelledAt !== null,
      cancelReason: r.cancelReason,
      cancelledAt: r.cancelledAt,
    }))
  }

  return {
    async search(actor: SessionUser, { q, page = 1, active = true, withBalance }: SearchSuppliersInput) {
      const show = canSeePrices(actor.role)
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
        return toSupplier(row, undefined, canSeePrices(actor.role))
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

    async names(actor: SessionUser, ids: string[]) {
      return (await repo.getMany(actor.workshopId, [...new Set(ids)])).map((r) => ({ id: r.id, name: r.name }))
    },

    async searchIds(actor: SessionUser, q: string) {
      return repo.searchIds(actor.workshopId, q, 500)
    },

    async findByRfc(actor: SessionUser, rfc: string) {
      return repo.findByRfc(actor.workshopId, rfc)
    },

    async paidFor(actor: SessionUser, receiptId: string) {
      return (await repo.paidByReceipt(actor.workshopId, [receiptId])).get(receiptId) ?? '0.00'
    },

    // ── Cuentas por pagar ───────────────────────────────────────────────────

    payables,

    async payments(actor: SessionUser, supplierId: string) {
      await getRow(actor, supplierId)
      return toPayments(actor, await repo.listPayments(actor.workshopId, supplierId))
    },

    /**
     * Registra un pago repartido entre facturas del proveedor. Cada abono debe
     * ser de una factura suya con saldo y no pasarse de él. El proveedor se
     * bloquea mientras tanto: dos pagos simultáneos no cubren dos veces el mismo saldo.
     */
    async createPayment(actor: SessionUser, input: SupplierPaymentInput) {
      const id = await inTransaction(async (unit) => {
        const supplier = await unit.repo.get(actor.workshopId, input.supplierId, { lock: true })
        if (!supplier) throw fieldError('supplierId', 'Proveedor no encontrado')
        // Los renglones en cero no abonan; los errores se reportan con el índice original (el del formulario).
        const used = input.allocations.map((a, i) => ({ ...a, i })).filter((a) => toHundredths(a.amount) > 0)
        const ids = used.map((a) => a.receiptId)
        if (new Set(ids).size !== ids.length) throw fieldError('allocations', 'Una factura aparece dos veces')
        const receipts = new Map((await purchases.creditReceipts(actor, { ids })).map((r) => [r.receiptId, r]))
        const paid = await unit.repo.paidByReceipt(actor.workshopId, ids)
        used.forEach(({ i, ...a }) => {
          const r = receipts.get(a.receiptId)
          if (!r || r.supplierId !== supplier.id) throw fieldError(`allocations.${i}.amount`, 'La factura no es de este proveedor o no es a crédito')
          const balance = toHundredths(r.total) - toHundredths(paid.get(a.receiptId) ?? '0')
          if (toHundredths(a.amount) > balance) {
            throw fieldError(`allocations.${i}.amount`, `Excede el saldo de la factura (${fromHundredths(balance)})`)
          }
        })
        const amount = fromHundredths(used.reduce((s, a) => s + toHundredths(a.amount), 0))
        const row = await unit.repo.insertPayment(actor.workshopId, {
          supplierId: supplier.id,
          paidOn: input.paidOn,
          method: input.method,
          reference: input.reference,
          notes: input.notes,
          amount,
          createdById: actor.id,
          allocations: used.map(({ receiptId, amount }) => ({ receiptId, amount })),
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

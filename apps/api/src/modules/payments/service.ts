import type { CustomerPaymentRow } from '@erp/db'
import {
  type Collections,
  type CustomerPayment,
  type CustomerPaymentInput,
  formatMoney,
  fromHundredths,
  isAdvanceStatus,
  ORDER_AUDIT_ENTITY,
  type OrderEventData,
  type OrderPayments,
  orderBalance,
  type OrderStatus,
  type PaymentSnapshot,
  type SearchCollectionsInput,
  summarizeCollections,
  toHundredths,
} from '@erp/shared'
import { mexicoToday } from '../../lib/dates.ts'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { CustomersService } from '../customers/service.ts'
import type { UsersService } from '../users/service.ts'
import type { PaymentsRepo } from './repo.ts'

/** La orden como la ve el módulo de cobros (la da el módulo `orders`). */
export type BillableOrder = { id: string; number: number; status: OrderStatus; total: string; customerId: string }

/** Lo que este módulo consulta de las órdenes, sobre la misma conexión que el cobro. */
export type OrderBilling = {
  /** La orden, bloqueada hasta el fin de la transacción: un cobro y un cambio a la cotización no se cruzan. */
  lock: (actor: SessionUser, id: string) => Promise<BillableOrder | null>
  get: (actor: SessionUser, id: string) => Promise<BillableOrder | null>
  numbers: (actor: SessionUser, ids: string[]) => Promise<{ id: string; number: number }[]>
}

/** Servicios ligados a una misma conexión: el cobro, su bitácora y el bloqueo de la orden van juntos. */
export type PaymentsUnit = { repo: PaymentsRepo; audit: AuditService; orders: OrderBilling }

type Deps = PaymentsUnit & {
  users: Pick<UsersService, 'getNames'>
  customers: Pick<CustomersService, 'getMany'>
  inTransaction: <T>(fn: (unit: PaymentsUnit) => Promise<T>) => Promise<T>
  /** Fecha de hoy (AAAA-MM-DD) en la zona del taller; se inyecta para probar. */
  today?: () => string
}

const ZERO = { paid: '0.00', refunded: '0.00' }
/** Rango máximo del resumen de cobros. */
const MAX_RANGE_DAYS = 366

const fieldError = (field: string, message: string) => new BusinessError(400, message, { [field]: [message] })

const snapshot = (r: CustomerPaymentRow): PaymentSnapshot => ({ paymentId: r.id, kind: r.kind, method: r.method, amount: r.amount })

const logEvent = (unit: PaymentsUnit, actor: SessionUser, orderId: string, event: OrderEventData) =>
  unit.audit.record(actor, { entityType: ORDER_AUDIT_ENTITY, entityId: orderId, ...event })

/**
 * Lo que el módulo `orders` consulta de los cobros (saldo de la orden, entregar
 * a crédito, cuentas por cobrar), sobre la conexión que se le dé.
 */
export function createOrderPayments(repo: PaymentsRepo) {
  return {
    /** Cobros y devoluciones vigentes por orden; las que no tienen, con ceros. */
    async sums(actor: SessionUser, orderIds: string[]) {
      const ids = [...new Set(orderIds)]
      const found = await repo.sumsByOrder(actor.workshopId, ids)
      return new Map(ids.map((id) => [id, found.get(id) ?? ZERO]))
    },
  }
}
export type OrderPaymentsLookup = ReturnType<typeof createOrderPayments>

const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000

/**
 * Cobros a clientes. El total de la orden lo da el módulo `orders`; aquí solo se
 * guardan cobros y devoluciones y se valida que no se cobre de más ni se devuelva
 * lo que no se cobró.
 */
export function createPaymentsService({ repo, audit, orders, users, customers, inTransaction, today = mexicoToday }: Deps) {
  async function toPayments(actor: SessionUser, rows: CustomerPaymentRow[]): Promise<CustomerPayment[]> {
    if (rows.length === 0) return []
    const [numbers, cs, us] = await Promise.all([
      orders.numbers(actor, [...new Set(rows.map((r) => r.orderId))]),
      customers.getMany(actor, rows.map((r) => r.customerId)),
      users.getNames(actor, rows.map((r) => r.createdById)),
    ])
    const numberOf = new Map(numbers.map((o) => [o.id, o.number]))
    const customerOf = new Map(cs.map((c) => [c.id, c.name]))
    const userOf = new Map(us.map((u) => [u.id, u.name]))
    return rows.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: numberOf.get(r.orderId) ?? 0,
      customer: { id: r.customerId, name: customerOf.get(r.customerId) ?? '' },
      kind: r.kind,
      paidOn: r.paidOn,
      method: r.method,
      amount: r.amount,
      reference: r.reference,
      notes: r.notes,
      createdBy: { id: r.createdById, name: userOf.get(r.createdById) ?? 'Usuario eliminado' },
      createdAt: r.createdAt,
      cancelled: r.cancelledAt !== null,
      cancelReason: r.cancelReason,
      cancelledAt: r.cancelledAt,
    }))
  }

  async function forOrder(actor: SessionUser, orderId: string): Promise<OrderPayments> {
    const order = await orders.get(actor, orderId)
    if (!order) throw notFound('Orden')
    const [rows, sums] = await Promise.all([
      repo.listByOrder(actor.workshopId, orderId),
      repo.sumsByOrder(actor.workshopId, [orderId]),
    ])
    return { summary: orderBalance(order, sums.get(orderId) ?? ZERO), payments: await toPayments(actor, rows) }
  }

  return {
    forOrder,

    /**
     * Registra un cobro o una devolución de la orden. Antes de terminarla, un
     * cobro es anticipo y puede pasar del total (la cotización puede crecer);
     * terminada o entregada, no pasa del saldo. Una devolución no pasa de lo que
     * está a favor del cliente. La orden queda bloqueada mientras tanto.
     */
    async create(actor: SessionUser, orderId: string, input: CustomerPaymentInput): Promise<OrderPayments> {
      await inTransaction(async (unit) => {
        const order = await unit.orders.lock(actor, orderId)
        if (!order) throw notFound('Orden')
        if (input.paidOn > today()) throw fieldError('paidOn', 'La fecha no puede ser posterior a hoy')
        const sums = (await unit.repo.sumsByOrder(actor.workshopId, [orderId])).get(orderId) ?? ZERO
        const balance = toHundredths(orderBalance(order, sums).balance)
        const amount = toHundredths(input.amount)
        if (input.kind === 'payment') {
          if (order.status === 'cancelled') throw new BusinessError(409, 'La orden está cancelada: no se le puede cobrar')
          if (!isAdvanceStatus(order.status)) {
            if (balance <= 0) throw new BusinessError(409, 'La orden ya está pagada')
            if (amount > balance) throw fieldError('amount', `Excede el saldo de la orden (${formatMoney(fromHundredths(balance))})`)
          }
        } else {
          if (balance >= 0) throw new BusinessError(409, 'No hay saldo a favor del cliente que devolver')
          if (amount > -balance) {
            throw fieldError('amount', `Solo hay ${formatMoney(fromHundredths(-balance))} a favor del cliente`)
          }
        }
        const row = await unit.repo.insert(actor.workshopId, {
          ...input,
          orderId,
          customerId: order.customerId,
          createdById: actor.id,
        })
        await logEvent(unit, actor, orderId, { action: 'payment_created', data: snapshot(row) })
      })
      return forOrder(actor, orderId)
    },

    /**
     * Cancela un cobro o una devolución (solo Administrador): deja de contar en
     * el saldo y queda en la lista como cancelado.
     */
    async cancel(actor: SessionUser, id: string, reason: string): Promise<OrderPayments> {
      const found = await repo.get(actor.workshopId, id)
      if (!found) throw notFound('Cobro')
      await inTransaction(async (unit) => {
        // Primero la orden (como al cobrar), luego el cobro: el mismo orden de bloqueo evita abrazos mortales.
        await unit.orders.lock(actor, found.orderId)
        const row = (await unit.repo.get(actor.workshopId, id, { lock: true }))!
        if (row.cancelledAt) throw new BusinessError(409, `${row.kind === 'refund' ? 'La devolución' : 'El cobro'} ya está cancelado`)
        await unit.repo.cancel(actor.workshopId, id, { cancelledById: actor.id, cancelReason: reason })
        await logEvent(unit, actor, row.orderId, { action: 'payment_cancelled', data: { ...snapshot(row), reason } })
      })
      return forOrder(actor, found.orderId)
    },

    /** Cobros y devoluciones de un rango de fechas (hoy por omisión) con totales por forma de pago. */
    async collections(actor: SessionUser, { from, to }: SearchCollectionsInput): Promise<Collections> {
      const end = to ?? from ?? today()
      const start = from ?? end
      if (daysBetween(start, end) > MAX_RANGE_DAYS) throw fieldError('to', 'El rango no puede pasar de un año')
      const payments = await toPayments(actor, await repo.listByDate(actor.workshopId, start, end))
      return { from: start, to: end, payments, ...summarizeCollections(payments) }
    },
  }
}

export type PaymentsService = ReturnType<typeof createPaymentsService>

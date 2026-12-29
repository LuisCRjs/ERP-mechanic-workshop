import type { BankAccountRow, CustomerPaymentRow } from '@erp/db'
import {
  type BankAccount,
  type BankAccountInput,
  canHaveSaleNote,
  type Collections,
  type CustomerPayment,
  type CustomerPaymentInput,
  formatComplementNumber,
  formatMoney,
  fromHundredths,
  isAdvanceStatus,
  isFiscalPayment,
  ORDER_AUDIT_ENTITY,
  type OrderEventData,
  type OrderPayments,
  orderBalance,
  type OrderStatus,
  type PaymentSnapshot,
  type SearchCollectionsInput,
  summarizeCollections,
  toHundredths,
  usesBankAccount,
} from '@erp/shared'
import { mexicoToday } from '../../lib/dates.ts'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { CustomersService } from '../customers/service.ts'
import type { PaymentComplementLookup } from '../invoices/complements.ts'
import type { OrderDocument } from '../orders/order-pdf.ts'
import type { UsersService } from '../users/service.ts'
import type { PaymentsRepo, PaymentSums } from './repo.ts'
import { renderSaleNotePdf } from './sale-note-pdf.ts'

/** La orden como la ve el módulo de cobros (la da el módulo `orders`). */
export type BillableOrder = { id: string; number: number; status: OrderStatus; total: string; customerId: string; wantsInvoice: boolean | null }

/** Lo que este módulo consulta de las órdenes, sobre la misma conexión que el cobro. */
export type OrderBilling = {
  /** La orden, bloqueada hasta el fin de la transacción: un cobro y un cambio a la cotización no se cruzan. */
  lock: (actor: SessionUser, id: string) => Promise<BillableOrder | null>
  get: (actor: SessionUser, id: string) => Promise<BillableOrder | null>
  numbers: (actor: SessionUser, ids: string[]) => Promise<{ id: string; number: number }[]>
  setWantsInvoice: (actor: SessionUser, id: string, wants: boolean) => Promise<void>
  /** Lo que ese cliente contestó en su última orden (sin contar `exceptId`); null si nunca. */
  lastWantsInvoice: (actor: SessionUser, customerId: string, exceptId: string) => Promise<boolean | null>
}

/** Servicios ligados a una misma conexión: el cobro, su bitácora y el bloqueo de la orden van juntos. */
export type PaymentsUnit = {
  repo: PaymentsRepo
  audit: AuditService
  orders: OrderBilling
  /** Complementos de pago hechos (los lleva el módulo `invoices`). */
  complements: PaymentComplementLookup
}

type Deps = PaymentsUnit & {
  users: Pick<UsersService, 'getNames'>
  customers: Pick<CustomersService, 'getMany'>
  /** Lo que lleva el PDF de una orden (la da el módulo `orders`). */
  orderDocument: (actor: SessionUser, orderId: string) => Promise<OrderDocument>
  inTransaction: <T>(fn: (unit: PaymentsUnit) => Promise<T>) => Promise<T>
  /** Fecha de hoy (AAAA-MM-DD) en la zona del taller; se inyecta para probar. */
  today?: () => string
}

const ZERO: PaymentSums = { paid: '0.00', refunded: '0.00', fiscal: '0.00', lastPaidOn: null }
/** Rango máximo del resumen de cobros. */
const MAX_RANGE_DAYS = 366

const fieldError = (field: string, message: string) => new BusinessError(400, message, { [field]: [message] })

const snapshot = (r: CustomerPaymentRow): PaymentSnapshot => ({ paymentId: r.id, kind: r.kind, method: r.method, amount: r.amount })

const toAccount = (r: BankAccountRow): BankAccount => ({ id: r.id, name: r.name, fiscal: r.fiscal, active: r.active })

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
    /** Órdenes que se terminaron de cobrar entre esas fechas. */
    lastPaidBetween: (actor: SessionUser, from: string, to: string) => repo.ordersLastPaid(actor.workshopId, from, to),
  }
}
export type OrderPaymentsLookup = ReturnType<typeof createOrderPayments>

/** Lo que el módulo `invoices` consulta de los cobros para sus complementos de pago. */
export function createInvoicePayments(repo: Pick<PaymentsRepo, 'get' | 'listByOrders'>) {
  const toPayment = (r: CustomerPaymentRow) => ({
    id: r.id,
    orderId: r.orderId,
    kind: r.kind,
    cancelled: r.cancelledAt !== null,
    amount: r.amount,
    method: r.method,
    paidOn: r.paidOn,
  })
  return {
    async get(actor: SessionUser, id: string) {
      const row = await repo.get(actor.workshopId, id)
      return row && toPayment(row)
    },
    ofOrders: async (actor: SessionUser, orderIds: string[]) => (await repo.listByOrders(actor.workshopId, orderIds)).map(toPayment),
  }
}
export type InvoicePayments = ReturnType<typeof createInvoicePayments>

/** Guarda la respuesta a "¿Quiere factura?" si cambió. La orden debe venir bloqueada. */
async function answerInvoice(unit: PaymentsUnit, actor: SessionUser, order: BillableOrder, wants: boolean) {
  if (order.wantsInvoice === wants) return
  await unit.orders.setWantsInvoice(actor, order.id, wants)
  await logEvent(unit, actor, order.id, { action: 'invoice_choice', data: { wants } })
}

/** La nota de la orden; si no la tiene, la hace. La orden debe venir bloqueada. */
async function ensureNote(unit: PaymentsUnit, actor: SessionUser, orderId: string) {
  const found = await unit.repo.getNote(actor.workshopId, orderId)
  if (found) return found
  const note = await unit.repo.insertNote(actor.workshopId, orderId, actor.id)
  await logEvent(unit, actor, orderId, { action: 'sale_note_created', data: { number: note.number } })
  return note
}

/** La cuenta a la que cayó el dinero; obligatoria si el taller ya registró las suyas. */
async function resolveAccount(unit: PaymentsUnit, actor: SessionUser, input: CustomerPaymentInput) {
  if (!usesBankAccount(input.method)) return null
  const accounts = (await unit.repo.listAccounts(actor.workshopId)).filter((a) => a.active)
  if (!accounts.length) return null
  const account = accounts.find((a) => a.id === input.accountId)
  if (!account) throw fieldError('accountId', input.kind === 'refund' ? 'Elige de qué cuenta sale' : 'Elige a qué cuenta cayó')
  return account
}

const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000

/**
 * Cobros a clientes. El total de la orden lo da el módulo `orders`; aquí solo se
 * guardan cobros y devoluciones y se valida que no se cobre de más ni se devuelva
 * lo que no se cobró.
 */
export function createPaymentsService({ repo, audit, orders, users, customers, orderDocument, inTransaction, today = mexicoToday }: Deps) {
  async function toPayments(actor: SessionUser, rows: CustomerPaymentRow[]): Promise<CustomerPayment[]> {
    if (rows.length === 0) return []
    const [numbers, cs, us, accounts] = await Promise.all([
      orders.numbers(actor, [...new Set(rows.map((r) => r.orderId))]),
      customers.getMany(actor, rows.map((r) => r.customerId)),
      users.getNames(actor, rows.map((r) => r.createdById)),
      rows.some((r) => r.accountId) ? repo.listAccounts(actor.workshopId) : [],
    ])
    const accountOf = new Map(accounts.map((a) => [a.id, { id: a.id, name: a.name }]))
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
      account: (r.accountId && accountOf.get(r.accountId)) || null,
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
    const [rows, sums, suggestedInvoice, note] = await Promise.all([
      repo.listByOrders(actor.workshopId, [orderId]),
      repo.sumsByOrder(actor.workshopId, [orderId]),
      orders.lastWantsInvoice(actor, order.customerId, orderId),
      repo.getNote(actor.workshopId, orderId),
    ])
    return {
      summary: orderBalance(order, sums.get(orderId) ?? ZERO),
      payments: await toPayments(actor, rows),
      wantsInvoice: order.wantsInvoice,
      suggestedInvoice,
      noteNumber: note?.number ?? null,
    }
  }

  return {
    forOrder,

    /**
     * Registra un cobro o una devolución de la orden. Antes de terminarla, un
     * cobro es anticipo y puede pasar del total (la cotización puede crecer);
     * terminada o entregada, no pasa del saldo. Una devolución no pasa de lo que
     * está a favor del cliente. La orden queda bloqueada mientras tanto.
     *
     * Al cobrar se pregunta si quiere factura; si no la quiere y el trabajo ya se
     * terminó, se hace su nota de venta.
     */
    async create(actor: SessionUser, orderId: string, { wantsInvoice, ...input }: CustomerPaymentInput): Promise<OrderPayments> {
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
            if (amount > balance) throw fieldError('amount', `Es más de lo que se debe (${formatMoney(fromHundredths(balance))})`)
          }
        } else {
          if (balance >= 0) throw new BusinessError(409, 'No hay nada que devolverle al cliente')
          if (amount > -balance) {
            throw fieldError('amount', `Solo hay ${formatMoney(fromHundredths(-balance))} a favor del cliente`)
          }
        }
        if (input.kind === 'payment' && (wantsInvoice ?? order.wantsInvoice) === null) {
          throw fieldError('wantsInvoice', 'Elige si quiere factura')
        }
        const account = await resolveAccount(unit, actor, { ...input, wantsInvoice })
        const row = await unit.repo.insert(actor.workshopId, {
          ...input,
          accountId: account?.id ?? null,
          fiscal: isFiscalPayment(input.method, account),
          orderId,
          customerId: order.customerId,
          createdById: actor.id,
        })
        await logEvent(unit, actor, orderId, { action: 'payment_created', data: snapshot(row) })
        if (input.kind !== 'payment') return
        const wants = (wantsInvoice ?? order.wantsInvoice)!
        await answerInvoice(unit, actor, order, wants)
        if (!wants && canHaveSaleNote(order)) await ensureNote(unit, actor, orderId)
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
        // Ante el SAT ese pago existe: primero se cancela allá.
        const complement = await unit.complements.ofPayment(actor, id)
        if (complement) throw new BusinessError(409, `Primero cancela su complemento de pago ${formatComplementNumber(complement.number)}`)
        await unit.repo.cancel(actor.workshopId, id, { cancelledById: actor.id, cancelReason: reason })
        await logEvent(unit, actor, row.orderId, { action: 'payment_cancelled', data: { ...snapshot(row), reason } })
      })
      return forOrder(actor, found.orderId)
    },

    /** El cliente cambió de opinión, o se le preguntó sin cobrarle. */
    async setWantsInvoice(actor: SessionUser, orderId: string, wants: boolean): Promise<OrderPayments> {
      await inTransaction(async (unit) => {
        const order = await unit.orders.lock(actor, orderId)
        if (!order) throw notFound('Orden')
        if (order.status === 'cancelled') throw new BusinessError(409, 'La orden está cancelada')
        await answerInvoice(unit, actor, order, wants)
      })
      return forOrder(actor, orderId)
    },

    /** Hace la nota de venta; si ya la tiene, la deja como está. */
    async createNote(actor: SessionUser, orderId: string): Promise<OrderPayments> {
      await inTransaction(async (unit) => {
        const order = await unit.orders.lock(actor, orderId)
        if (!order) throw notFound('Orden')
        if (!canHaveSaleNote(order)) throw new BusinessError(409, 'La nota de venta se hace cuando la orden esté terminada')
        await ensureNote(unit, actor, orderId)
      })
      return forOrder(actor, orderId)
    },

    async notePdf(actor: SessionUser, orderId: string) {
      const note = await repo.getNote(actor.workshopId, orderId)
      if (!note) throw notFound('Nota de venta')
      const [document, { summary, payments }] = await Promise.all([orderDocument(actor, orderId), forOrder(actor, orderId)])
      const methods = [...new Set(payments.filter((p) => !p.cancelled && p.kind === 'payment').map((p) => p.method))]
      return { number: note.number, pdf: await renderSaleNotePdf({ ...document, note, summary, methods }) }
    },

    async accounts(actor: SessionUser): Promise<BankAccount[]> {
      return (await repo.listAccounts(actor.workshopId)).map(toAccount)
    },

    /** Cambiar si es fiscal solo cuenta para los cobros que sigan. */
    async saveAccount(actor: SessionUser, id: string | null, input: BankAccountInput): Promise<BankAccount> {
      const same = (await repo.listAccounts(actor.workshopId)).find((a) => a.name.toLowerCase() === input.name.toLowerCase())
      const duplicated = () => fieldError('name', 'Ya hay una cuenta con ese nombre')
      if (same && same.id !== id) throw duplicated()
      const row = id ? await repo.updateAccount(actor.workshopId, id, input) : await repo.insertAccount(actor.workshopId, input)
      if (!row) throw id ? notFound('Cuenta') : duplicated()
      return toAccount(row)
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

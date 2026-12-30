import {
  type CancelMotive,
  complementDueOn,
  type ComplementInput,
  type ComplementList,
  COMPLEMENT_SERIES,
  formatComplementNumber,
  formatInvoiceNumber,
  formatMoney,
  INVOICE_SERIES,
  isLiveInvoice,
  type MissingComplement,
  nextComplement,
  ORDER_AUDIT_ENTITY,
  type OrderEventData,
  type PaymentComplement,
  SAT_FORM_OF_METHOD,
} from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { OrderDocument } from '../orders/order-pdf.ts'
import type { OrderInvoicing } from '../orders/service.ts'
import type { InvoicePayments } from '../payments/service.ts'
import type { UsersService } from '../users/service.ts'
import { readCfdi } from './cfdi.ts'
import { renderComplementPdf } from './complement-pdf.ts'
import type { ComplementData, ComplementsRepo } from './complements-repo.ts'
import type { DocumentMail } from './document-mail.ts'
import { type InvoicingProvider, ProviderError } from './provider.ts'
import type { InvoiceData, InvoicesRepo } from './repo.ts'
import { createStamping } from './stamping.ts'

/** Servicios ligados a una misma conexión: el complemento, la orden bloqueada y la bitácora van juntos. */
export type ComplementsUnit = {
  repo: ComplementsRepo
  invoices: Pick<InvoicesRepo, 'get' | 'listByOrders'>
  payments: InvoicePayments
  orders: Pick<OrderInvoicing, 'lock' | 'numbers'>
  audit: AuditService
}

type Deps = {
  unit: ComplementsUnit
  inTransaction: <T>(fn: (unit: ComplementsUnit) => Promise<T>) => Promise<T>
  users: Pick<UsersService, 'getNames'>
  provider: InvoicingProvider | null
  mail: DocumentMail
  orderDocument: (actor: SessionUser, orderId: string) => Promise<OrderDocument>
  now?: () => Date
}

const logEvent = (unit: ComplementsUnit, actor: SessionUser, orderId: string, event: OrderEventData) =>
  unit.audit.record(actor, { entityType: ORDER_AUDIT_ENTITY, entityId: orderId, ...event })

/** Lo que el módulo `payments` consulta antes de cancelar un cobro, sobre la conexión que se le dé. */
export function createPaymentComplementLookup(repo: Pick<ComplementsRepo, 'liveOfPayment'>) {
  return { ofPayment: (actor: SessionUser, paymentId: string) => repo.liveOfPayment(actor.workshopId, paymentId) }
}
export type PaymentComplementLookup = ReturnType<typeof createPaymentComplementLookup>

/** El SAT pide hora y el cobro solo guarda el día: va a mediodía, sin pasar de ahora. */
export function paidAt(day: string, now: Date): Date {
  const noon = new Date(`${day}T12:00:00-06:00`)
  return noon > now ? now : noon
}

/**
 * Complementos de pago: uno por cada cobro de una orden con factura "paga después".
 * El número de pago y lo que se debía salen de los complementos anteriores; lo que
 * se debía se compara con lo que dice el proveedor antes de timbrar.
 */
export function createComplementsService({ unit, inTransaction, users, provider, mail, orderDocument, now = () => new Date() }: Deps) {
  const { repo } = unit
  const stamping = createStamping<ComplementsUnit, ComplementData>({
    provider,
    store: (u) => u.repo,
    unit,
    inTransaction,
    now,
    folio: (row) => formatComplementNumber(row.number),
    onIssued: async (tx, actor, row) => {
      const invoice = await tx.invoices.get(actor.workshopId, row.invoiceId)
      await logEvent(tx, actor, row.orderId, { action: 'complement_issued', data: { number: row.number, invoiceNumber: invoice!.number, amount: row.amount } })
    },
    onCancelled: (tx, actor, row, data) => logEvent(tx, actor, row.orderId, { action: 'complement_cancelled', data: { number: row.number, ...data } }),
  })

  async function toComplements(actor: SessionUser, rows: ComplementData[]): Promise<PaymentComplement[]> {
    if (rows.length === 0) return []
    const orderIds = [...new Set(rows.map((r) => r.orderId))]
    const [invoices, numbers, names] = await Promise.all([
      unit.invoices.listByOrders(actor.workshopId, orderIds),
      unit.orders.numbers(actor, orderIds),
      users.getNames(actor, rows.map((r) => r.createdById)),
    ])
    const invoiceOf = new Map(invoices.map((i) => [i.id, i]))
    const numberOf = new Map(numbers.map((o) => [o.id, o.number]))
    const nameOf = new Map(names.map((u) => [u.id, u.name]))
    return rows.map((r) => {
      const { workshopId: _w, providerId: _p, attemptedAt: _a, createdById, ...row } = r
      const invoice = invoiceOf.get(r.invoiceId)!
      return {
        ...row,
        invoiceNumber: invoice.number,
        orderNumber: numberOf.get(r.orderId) ?? 0,
        receiver: { rfc: invoice.receiver.rfc, legalName: invoice.receiver.legalName },
        createdBy: { id: createdById, name: nameOf.get(createdById) ?? 'Usuario eliminado' },
      }
    })
  }
  const toComplement = async (actor: SessionUser, row: ComplementData) => (await toComplements(actor, [row]))[0]!

  async function getRow(actor: SessionUser, id: string) {
    const row = await repo.get(actor.workshopId, id)
    if (!row) throw notFound('Complemento')
    return row
  }

  /** Folio y saldo guardados, con la orden bloqueada: ni otro complemento ni una cancelación del cobro se cruzan. */
  async function reserve(actor: SessionUser, paymentId: string, input: ComplementInput) {
    const found = await unit.payments.get(actor, paymentId)
    if (!found) throw notFound('Cobro')
    return inTransaction(async (tx) => {
      await tx.orders.lock(actor, found.orderId)
      const payment = (await tx.payments.get(actor, paymentId))!
      const [invoices, complements] = await Promise.all([
        tx.invoices.listByOrders(actor.workshopId, [payment.orderId]),
        tx.repo.listByOrders(actor.workshopId, [payment.orderId]),
      ])
      const next = nextComplement(payment, invoices, complements)
      if (!next) {
        const done = complements.find((c) => c.paymentId === paymentId && isLiveInvoice(c.status))
        throw new BusinessError(409, done ? `Ya tiene el complemento ${formatComplementNumber(done.number)}` : 'Este cobro no lleva complemento de pago')
      }
      // Mientras no se sepa cómo quedó otro de la misma factura, no se sabe cuánto se debe.
      const waiting = complements.find((c) => c.invoiceId === next.invoiceId && (c.status === 'pending' || c.status === 'cancel_pending'))
      if (waiting) throw new BusinessError(409, `Primero revisa cómo quedó ${formatComplementNumber(waiting.number)}`)
      const paymentForm = SAT_FORM_OF_METHOD[payment.method] ?? input.paymentForm
      if (!paymentForm) throw new BusinessError(400, 'Elige la forma de pago', { paymentForm: ['Elige la forma de pago'] })

      const attempt = {
        invoiceId: next.invoiceId,
        paidOn: payment.paidOn,
        paymentForm,
        amount: next.amount,
        installment: next.installment,
        previousBalance: next.previousBalance,
        createdById: actor.id,
      }
      const failed = complements.find((c) => c.paymentId === paymentId && c.status === 'failed')
      const row = failed
        ? await tx.repo.change(actor.workshopId, failed.id, ['failed'], { ...attempt, status: 'pending', error: null, providerId: null, attemptedAt: now() })
        : await tx.repo.insert(actor.workshopId, { ...attempt, number: await tx.repo.nextNumber(actor.workshopId), orderId: payment.orderId, paymentId })
      return { row: row!, invoice: invoices.find((i) => i.id === next.invoiceId)! }
    })
  }

  /**
   * Lo que se debe de la factura tiene que ser lo mismo allá que aquí. El número de
   * pago es el de aquí: el proveedor también cuenta los complementos cancelados.
   */
  async function createDraft(p: InvoicingProvider, row: ComplementData, invoice: InvoiceData) {
    const paid = await p.paymentSummary(invoice.providerId!, row.amount)
    if (paid.previousBalance !== row.previousBalance) {
      throw new ProviderError(
        'rejected',
        `En Facturapi, a ${formatInvoiceNumber(invoice.number)} le faltan ${formatMoney(paid.previousBalance)} por pagar y aquí ${formatMoney(row.previousBalance)}: no se timbró`,
      )
    }
    return p.createPaymentDraft({
      externalId: row.id,
      series: COMPLEMENT_SERIES,
      folio: row.number,
      receiver: invoice.receiver,
      paymentForm: row.paymentForm,
      paidAt: paidAt(row.paidOn, now()),
      invoice: { ...paid, installment: row.installment, series: INVOICE_SERIES, folio: invoice.number },
    })
  }

  return {
    async forOrder(actor: SessionUser, orderId: string) {
      return toComplements(actor, await repo.listByOrders(actor.workshopId, [orderId]))
    },

    /** Hace el complemento de un cobro. Si no se supo si quedó, lo devuelve `pending`. */
    async issue(actor: SessionUser, paymentId: string, input: ComplementInput): Promise<PaymentComplement> {
      stamping.connected()
      const { row, invoice } = await reserve(actor, paymentId, input)
      return toComplement(actor, await stamping.stamp(actor, row, (p) => createDraft(p, row, invoice)))
    },

    async refresh(actor: SessionUser, id: string) {
      return toComplement(actor, await stamping.refresh(actor, await getRow(actor, id)))
    },

    /** Del más nuevo al más viejo: los que siguen se calcularon con el saldo que dejó este. */
    async cancel(actor: SessionUser, id: string, motive: CancelMotive) {
      const row = await getRow(actor, id)
      const later = (await repo.listByOrders(actor.workshopId, [row.orderId])).find(
        (c) => c.invoiceId === row.invoiceId && c.installment > row.installment && isLiveInvoice(c.status),
      )
      if (row.status === 'valid' && later) throw new BusinessError(409, `Primero cancela ${formatComplementNumber(later.number)}, que se hizo después`)
      return toComplement(actor, await stamping.cancel(actor, row, motive))
    },

    async xml(actor: SessionUser, id: string) {
      const row = await getRow(actor, id)
      return { number: row.number, xml: await stamping.xml(actor, row) }
    },

    async pdf(actor: SessionUser, id: string) {
      const row = await getRow(actor, id)
      const [xml, document, complement, invoice] = await Promise.all([
        stamping.xml(actor, row),
        orderDocument(actor, row.orderId),
        toComplement(actor, row),
        unit.invoices.get(actor.workshopId, row.invoiceId),
      ])
      const pdf = await renderComplementPdf({
        cfdi: readCfdi(xml),
        number: row.number,
        createdBy: complement.createdBy.name,
        stampedAt: row.stampedAt!,
        test: row.test,
        cancelled: row.status === 'cancelled',
        showVehicle: invoice!.showVehicle,
        document,
      })
      return { number: row.number, pdf }
    },

    /** Se lo manda por correo al cliente. */
    async email(actor: SessionUser, id: string, to: string) {
      mail.ready()
      const row = await getRow(actor, id)
      if (row.status !== 'valid') throw new BusinessError(409, `${formatComplementNumber(row.number)} no está vigente: no se puede mandar`)
      const invoice = (await unit.invoices.get(actor.workshopId, row.invoiceId))!
      const [{ xml }, { pdf }] = [await this.xml(actor, id), await this.pdf(actor, id)]
      await mail.send(actor, to, {
        kind: 'complement',
        number: row.number,
        orderId: row.orderId,
        customerId: invoice.customerId,
        legalName: invoice.receiver.legalName,
        test: row.test,
        what: `el complemento de pago ${formatComplementNumber(row.number)} por ${formatMoney(row.amount)}, de la factura ${formatInvoiceNumber(invoice.number)}`,
        pdf,
        xml,
      })
    },

    /** Cobros a los que les falta, el que vence primero arriba, y los hechos en el mes. */
    async list(actor: SessionUser, month: string): Promise<ComplementList> {
      const open = await repo.ordersWithOpenInvoice(actor.workshopId)
      const [items, invoices, complements, payments, numbers] = await Promise.all([
        repo.listByMonth(actor.workshopId, month),
        unit.invoices.listByOrders(actor.workshopId, open),
        repo.listByOrders(actor.workshopId, open),
        unit.payments.ofOrders(actor, open),
        unit.orders.numbers(actor, open),
      ])
      const invoiceOf = new Map(invoices.map((i) => [i.id, i]))
      const numberOf = new Map(numbers.map((o) => [o.id, o.number]))
      const missing = payments.flatMap((p): MissingComplement[] => {
        const next = nextComplement(p, invoices, complements)
        if (!next) return []
        const invoice = invoiceOf.get(next.invoiceId)!
        return [
          {
            paymentId: p.id,
            orderId: p.orderId,
            orderNumber: numberOf.get(p.orderId) ?? 0,
            invoiceNumber: invoice.number,
            legalName: invoice.receiver.legalName,
            paidOn: p.paidOn,
            dueOn: complementDueOn(p.paidOn),
            amount: next.amount,
          },
        ]
      })
      return { missing: missing.sort((a, b) => a.paidOn.localeCompare(b.paidOn)), items: await toComplements(actor, items) }
    },
  }
}
export type ComplementsService = ReturnType<typeof createComplementsService>

import {
  type CancelMotive,
  computeTotals,
  formatComplementNumber,
  formatInvoiceNumber,
  formatMoney,
  GENERIC_RFC,
  type Invoice,
  invoiceAmounts,
  invoiceBlocker,
  type InvoiceDraft,
  type InvoiceInput,
  type InvoiceList,
  INVOICE_SERIES,
  INVOICES_PER_PAGE,
  invoiceTotalTolerance,
  isCompanyRfc,
  isLiveInvoice,
  LABOR_SAT_PRODUCT_KEY,
  ORDER_AUDIT_ENTITY,
  type OrderEventData,
  type OrderInvoice,
  type OrderInvoices,
  type OrderItem,
  PART_UNIT_LABELS,
  PART_UNIT_SAT_KEYS,
  parseInvoiceNumber,
  type Quote,
  type SearchInvoicesInput,
  SERVICE_SAT_UNIT_KEY,
  toHundredths,
} from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AuditService } from '../audit/service.ts'
import type { CustomersService } from '../customers/service.ts'
import type { PartSatKeys } from '../inventory/service.ts'
import type { OrderDocument } from '../orders/order-pdf.ts'
import type { OrderInvoicing } from '../orders/service.ts'
import type { ServiceSatKeys } from '../services/service.ts'
import type { UsersService } from '../users/service.ts'
import type { WorkshopsService } from '../workshops/service.ts'
import { readCfdi } from './cfdi.ts'
import { renderInvoicePdf } from './invoice-pdf.ts'
import type { ComplementsService } from './complements.ts'
import type { DocumentMail } from './document-mail.ts'
import { type InvoicingProvider, ProviderError, type ProviderLine } from './provider.ts'
import type { InvoiceData, InvoicesRepo } from './repo.ts'
import { createStamping } from './stamping.ts'

/** Servicios ligados a una misma conexión: la factura, la orden bloqueada y la bitácora van juntas. */
export type InvoicesUnit = {
  repo: InvoicesRepo
  audit: AuditService
  orders: OrderInvoicing
  customers: Pick<CustomersService, 'saveTaxData'>
  parts: PartSatKeys
  services: ServiceSatKeys
}

type Deps = InvoicesUnit & {
  users: Pick<UsersService, 'getNames'>
  workshops: Pick<WorkshopsService, 'get'>
  provider: InvoicingProvider | null
  complements: Pick<ComplementsService, 'forOrder'>
  mail: DocumentMail
  /** Lo que va en el PDF además del CFDI: taller, vehículo y orden. */
  orderDocument: (actor: SessionUser, orderId: string) => Promise<OrderDocument>
  inTransaction: <T>(fn: (unit: InvoicesUnit) => Promise<T>) => Promise<T>
  now?: () => Date
}

const logEvent = (unit: InvoicesUnit, actor: SessionUser, orderId: string, event: OrderEventData) =>
  unit.audit.record(actor, { entityType: ORDER_AUDIT_ENTITY, entityId: orderId, ...event })

/** Lo que el módulo `orders` consulta de las facturas, sobre la conexión que se le dé. */
export function createOrderInvoices(repo: Pick<InvoicesRepo, 'live'>) {
  return {
    /** Factura vigente o en proceso de cada orden; las que no tienen no aparecen. */
    async active(actor: SessionUser, orderIds: string[]): Promise<Map<string, OrderInvoice>> {
      const rows = await repo.live(actor.workshopId, [...new Set(orderIds)])
      return new Map(rows.map(({ orderId, ...invoice }) => [orderId, invoice]))
    },
  }
}
export type OrderInvoicesLookup = ReturnType<typeof createOrderInvoices>

/** Unidad y clave del SAT que ya se conocen de cada renglón. */
async function knownKeys(actor: SessionUser, unit: Pick<InvoicesUnit, 'parts' | 'services'>, items: OrderItem[]) {
  const [parts, services] = await Promise.all([
    unit.parts.get(actor, items.flatMap((i) => (i.partId ? [i.partId] : []))),
    unit.services.get(actor, items.flatMap((i) => (i.serviceId ? [i.serviceId] : []))),
  ])
  const partOf = new Map(parts.map((p) => [p.id, p]))
  const serviceOf = new Map(services.map((s) => [s.id, s]))
  return (item: OrderItem) => {
    if (item.kind === 'part') {
      const part = item.partId ? partOf.get(item.partId) : undefined
      const unitOf = part?.unit ?? 'piece'
      return { productKey: part?.productKey ?? null, unitKey: part?.unitKey ?? PART_UNIT_SAT_KEYS[unitOf], unitName: PART_UNIT_LABELS[unitOf] }
    }
    const service = item.serviceId ? serviceOf.get(item.serviceId) : undefined
    return {
      productKey: service?.productKey ?? LABOR_SAT_PRODUCT_KEY,
      // Por horas la cantidad son horas, no servicios.
      ...(item.laborMode === 'hourly' ? { unitKey: 'HUR', unitName: 'Hora' } : { unitKey: service?.unitKey ?? SERVICE_SAT_UNIT_KEY, unitName: 'Servicio' }),
    }
  }
}

/** Renglones que sí llevan importe, con sus importes para el CFDI. */
function billedItems(quote: Quote) {
  const amounts = invoiceAmounts(quote.items, quote.discount, computeTotals(quote.items, quote.discount).orderDiscount)
  return quote.items.flatMap((item, i) => (amounts[i] ? [{ item, ...amounts[i] }] : []))
}

/**
 * Facturas a clientes. Primero se guarda la factura con su folio y después se
 * timbra (`stamping.ts`), si su total es el de la orden.
 */
export function createInvoicesService({ users, workshops, provider, complements, mail, orderDocument, inTransaction, now = () => new Date(), ...unit }: Deps) {
  const { repo, orders } = unit
  const stamping = createStamping<InvoicesUnit, InvoiceData, { total: string }>({
    provider,
    store: (u) => u.repo,
    unit,
    inTransaction,
    now,
    folio: (row) => formatInvoiceNumber(row.number),
    stamped: (done) => ({ total: done.total }),
    onIssued: (tx, actor, row) => logEvent(tx, actor, row.orderId, { action: 'invoice_issued', data: { number: row.number, total: row.total } }),
    onCancelled: (tx, actor, row, data) => logEvent(tx, actor, row.orderId, { action: 'invoice_cancelled', data: { number: row.number, ...data } }),
  })

  async function toInvoices(actor: SessionUser, rows: InvoiceData[]): Promise<Invoice[]> {
    if (rows.length === 0) return []
    const [numbers, names] = await Promise.all([
      orders.numbers(actor, rows.map((r) => r.orderId)),
      users.getNames(actor, rows.map((r) => r.createdById)),
    ])
    const numberOf = new Map(numbers.map((o) => [o.id, o.number]))
    const nameOf = new Map(names.map((u) => [u.id, u.name]))
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      orderId: r.orderId,
      orderNumber: numberOf.get(r.orderId) ?? 0,
      customerId: r.customerId,
      receiver: { rfc: r.receiver.rfc, legalName: r.receiver.legalName },
      paymentMethod: r.paymentMethod,
      paymentForm: r.paymentForm,
      total: r.total,
      uuid: r.uuid,
      test: r.test,
      error: r.error,
      createdBy: { id: r.createdById, name: nameOf.get(r.createdById) ?? 'Usuario eliminado' },
      createdAt: r.createdAt,
      stampedAt: r.stampedAt,
      cancelMotive: r.cancelMotive,
      cancelledAt: r.cancelledAt,
    }))
  }
  const toInvoice = async (actor: SessionUser, row: InvoiceData) => (await toInvoices(actor, [row]))[0]!

  async function getRow(actor: SessionUser, id: string) {
    const row = await repo.get(actor.workshopId, id)
    if (!row) throw new BusinessError(404, 'Factura no encontrada')
    return row
  }

  /** Folio y datos guardados, con la orden bloqueada: desde aquí ya no cambia ni se factura dos veces. */
  async function reserve(actor: SessionUser, orderId: string, input: InvoiceInput) {
    const workshop = await workshops.get(actor)
    return inTransaction(async (tx) => {
      const order = await tx.orders.lock(actor, orderId)
      if (!order) throw notFound('Orden')
      const current = await tx.repo.current(actor.workshopId, orderId)
      const blocker = invoiceBlocker({ ...order, invoice: current && current.status !== 'failed' ? current : null })
      if (blocker) throw new BusinessError(409, blocker)
      if (input.receiver.rfc === GENERIC_RFC && input.receiver.postalCode !== workshop.postalCode) {
        throw new BusinessError(400, 'Sin RFC va el código postal del taller', { 'receiver.postalCode': ['Sin RFC va el código postal del taller'] })
      }
      // Una persona en RESICO que le factura a una empresa lleva retención de ISR, que aquí no se calcula.
      if (workshop.taxRegime === '626' && workshop.rfc && !isCompanyRfc(workshop.rfc) && isCompanyRfc(input.receiver.rfc)) {
        throw new BusinessError(409, 'El taller está en RESICO: a una empresa hay que retenerle ISR y todavía no se puede desde aquí')
      }

      const known = await knownKeys(actor, tx, order.quote.items)
      const chosen = new Map(input.items.map((i) => [i.itemId, i.satProductKey]))
      const lines: ProviderLine[] = []
      for (const { item, discount } of billedItems(order.quote)) {
        const { productKey, unitKey, unitName } = known(item)
        const satProductKey = chosen.get(item.id) ?? productKey
        if (!satProductKey) throw new BusinessError(400, `Falta la clave del SAT de ${item.description}`)
        lines.push({ description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, discount, satProductKey, satUnitKey: unitKey, unitName })
        if (item.partId && !productKey) await tx.parts.learn(actor, item.partId, satProductKey)
      }

      const attempt = { receiver: input.receiver, paymentMethod: input.paymentMethod, paymentForm: input.paymentForm, showVehicle: input.showVehicle, total: order.total }
      await tx.customers.saveTaxData(actor, order.customerId, input.receiver)
      const row = current
        ? await tx.repo.change(actor.workshopId, current.id, ['failed'], { ...attempt, status: 'pending', error: null, providerId: null, attemptedAt: now(), createdById: actor.id })
        : await tx.repo.insert(actor.workshopId, {
            ...attempt,
            number: await tx.repo.nextNumber(actor.workshopId),
            orderId,
            customerId: order.customerId,
            createdById: actor.id,
          })
      return { row: row!, lines }
    })
  }

  return {
    async forOrder(actor: SessionUser, orderId: string): Promise<OrderInvoices> {
      const [invoices, done] = await Promise.all([
        repo.listByOrders(actor.workshopId, [orderId]).then((rows) => toInvoices(actor, rows)),
        complements.forOrder(actor, orderId),
      ])
      return { ready: provider !== null, invoices, complements: done }
    },

    /** Lo que se va a facturar, con la clave del SAT que ya se conoce de cada renglón. */
    async draft(actor: SessionUser, orderId: string): Promise<InvoiceDraft> {
      const order = await orders.get(actor, orderId)
      if (!order) throw notFound('Orden')
      const known = await knownKeys(actor, unit, order.quote.items)
      return {
        items: billedItems(order.quote).map(({ item }) => ({
          itemId: item.id,
          description: item.description,
          total: item.netAmount,
          satProductKey: known(item).productKey,
        })),
      }
    },

    async searchProducts(q: string) {
      return stamping
        .connected()
        .searchProducts(q)
        .catch((err: unknown) => {
          throw err instanceof ProviderError ? new BusinessError(502, err.message) : err
        })
    },

    /** Factura la orden. Si no se supo si quedó, la devuelve `pending`. */
    async issue(actor: SessionUser, orderId: string, input: InvoiceInput): Promise<Invoice> {
      stamping.connected()
      const { row, lines } = await reserve(actor, orderId, input)
      const issued = await stamping.stamp(
        actor,
        row,
        (p) =>
          p.createDraft({
            externalId: row.id,
            series: INVOICE_SERIES,
            folio: row.number,
            receiver: row.receiver,
            paymentMethod: row.paymentMethod,
            paymentForm: row.paymentForm,
            lines,
          }),
        (draft) =>
          Math.abs(toHundredths(draft.total) - toHundredths(row.total)) > invoiceTotalTolerance(lines.length)
            ? `La factura saldría por ${formatMoney(draft.total)} y la orden es de ${formatMoney(row.total)}: no se timbró`
            : null,
      )
      return toInvoice(actor, issued)
    },

    /** Vuelve a preguntar por una en proceso o con la cancelación en espera. */
    async refresh(actor: SessionUser, id: string): Promise<Invoice> {
      return toInvoice(actor, await stamping.refresh(actor, await getRow(actor, id)))
    },

    async cancel(actor: SessionUser, id: string, motive: CancelMotive): Promise<Invoice> {
      const row = await getRow(actor, id)
      const complement = (await complements.forOrder(actor, row.orderId)).find((c) => c.invoiceId === row.id && isLiveInvoice(c.status))
      if (complement) throw new BusinessError(409, `Primero cancela su complemento de pago ${formatComplementNumber(complement.number)}`)
      return toInvoice(actor, await stamping.cancel(actor, row, motive))
    },

    async xml(actor: SessionUser, id: string) {
      const row = await getRow(actor, id)
      return { number: row.number, xml: await stamping.xml(actor, row) }
    },

    async pdf(actor: SessionUser, id: string) {
      const row = await getRow(actor, id)
      const [xml, document, [invoice]] = await Promise.all([stamping.xml(actor, row), orderDocument(actor, row.orderId), toInvoices(actor, [row])])
      const pdf = await renderInvoicePdf({
        cfdi: readCfdi(xml),
        number: row.number,
        createdBy: invoice!.createdBy.name,
        stampedAt: row.stampedAt!,
        test: row.test,
        cancelled: row.status === 'cancelled',
        showVehicle: row.showVehicle,
        document,
      })
      return { number: row.number, pdf }
    },

    /** Se la manda por correo al cliente. */
    async email(actor: SessionUser, id: string, to: string) {
      mail.ready()
      const row = await getRow(actor, id)
      if (row.status !== 'valid') throw new BusinessError(409, `${formatInvoiceNumber(row.number)} no está vigente: no se puede mandar`)
      const [{ xml }, { pdf }] = [await this.xml(actor, id), await this.pdf(actor, id)]
      await mail.send(actor, to, {
        kind: 'invoice',
        number: row.number,
        orderId: row.orderId,
        customerId: row.customerId,
        legalName: row.receiver.legalName,
        test: row.test,
        what: `la factura ${formatInvoiceNumber(row.number)} por ${formatMoney(row.total)}`,
        pdf,
        xml,
      })
    },

    /** Facturas timbradas en un mes, para el contador. */
    async search(actor: SessionUser, { month, q, page = 1 }: SearchInvoicesInput): Promise<InvoiceList> {
      const perPage = INVOICES_PER_PAGE
      const { items, total, amount } = await repo.search(actor.workshopId, {
        month,
        q: q || undefined,
        number: q ? parseInvoiceNumber(q) : null,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      return { items: await toInvoices(actor, items), total, page, perPage, amount }
    },
  }
}

export type InvoicesService = ReturnType<typeof createInvoicesService>

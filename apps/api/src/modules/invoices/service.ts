import {
  type CancelMotive,
  computeTotals,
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
import { type InvoicingProvider, ProviderError, type ProviderInvoice, type ProviderLine } from './provider.ts'
import type { InvoiceData, InvoicesRepo } from './repo.ts'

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
  /** Lo que va en el PDF además del CFDI: taller, vehículo y orden. */
  orderDocument: (actor: SessionUser, orderId: string) => Promise<OrderDocument>
  inTransaction: <T>(fn: (unit: InvoicesUnit) => Promise<T>) => Promise<T>
  now?: () => Date
}

/** Lo que dura un intento: pasado este tiempo, un borrador sin timbrar ya no se va a timbrar solo. */
const ATTEMPT_MS = 10 * 60_000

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
 * manda al proveedor como borrador, se compara su total con el de la orden y
 * solo entonces se timbra. Si se corta a la mitad queda `pending` con el id del
 * proveedor, y con él se averigua qué pasó: nunca se timbra dos veces.
 */
export function createInvoicesService({ users, workshops, provider, orderDocument, inTransaction, now = () => new Date(), ...unit }: Deps) {
  const { repo, orders } = unit

  function connected(): InvoicingProvider {
    if (!provider) throw new BusinessError(503, 'Todavía no se conecta Facturapi: pide que lo configuren')
    return provider
  }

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

  /** No se logró: el folio se queda para el siguiente intento y la orden se libera. */
  async function fail(actor: SessionUser, row: InvoiceData, message: string) {
    await repo.change(actor.workshopId, row.id, ['pending'], { status: 'failed', error: message, providerId: null })
  }

  /** Quedó timbrada: se guarda con su XML y se anota en el Historial. */
  async function settle(actor: SessionUser, row: InvoiceData, done: ProviderInvoice): Promise<InvoiceData> {
    // Sin el XML la factura vale igual: se vuelve a pedir al descargarla.
    const xml = await connected().xml(done.id).catch(() => null)
    return inTransaction(async (tx) => {
      const changed = await tx.repo.change(actor.workshopId, row.id, ['pending'], {
        status: 'valid',
        uuid: done.uuid,
        total: done.total,
        test: done.test,
        xml,
        error: null,
        stampedAt: now(),
      })
      if (!changed) return (await tx.repo.get(actor.workshopId, row.id))!
      await logEvent(tx, actor, row.orderId, { action: 'invoice_issued', data: { number: row.number, total: done.total } })
      return changed
    })
  }

  /** Averigua qué pasó con una que quedó en proceso. */
  async function resolvePending(actor: SessionUser, row: InvoiceData): Promise<InvoiceData> {
    const p = connected()
    const old = now().getTime() - row.attemptedAt.getTime() > ATTEMPT_MS
    if (!row.providerId) {
      // Se cortó antes de tener borrador: no hay nada timbrado.
      if (old) await fail(actor, row, 'Se interrumpió antes de facturar')
      return getRow(actor, row.id)
    }
    const found = await p.get(row.providerId)
    if (found.status === 'valid') return settle(actor, row, found)
    if (found.status === 'failed' || (found.status === 'draft' && old)) {
      // Se borra allá antes de soltarla aquí: así ya no se puede timbrar después.
      await p.deleteDraft(found.id)
      await fail(actor, row, 'El SAT no la recibió')
    }
    return getRow(actor, row.id)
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

      const attempt = { receiver: input.receiver, paymentMethod: input.paymentMethod, paymentForm: input.paymentForm, total: order.total }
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
      return { ready: provider !== null, invoices: await toInvoices(actor, await repo.listByOrder(actor.workshopId, orderId)) }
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
      return connected()
        .searchProducts(q)
        .catch((err: unknown) => {
          throw err instanceof ProviderError ? new BusinessError(502, err.message) : err
        })
    },

    /** Factura la orden. Si no se supo si quedó, la devuelve `pending`. */
    async issue(actor: SessionUser, orderId: string, input: InvoiceInput): Promise<Invoice> {
      const p = connected()
      const { row, lines } = await reserve(actor, orderId, input)
      const refuse = async (message: string): Promise<never> => {
        await fail(actor, row, message)
        throw new BusinessError(422, message)
      }

      let draft: ProviderInvoice
      try {
        draft = await p.createDraft({
          externalId: row.id,
          series: INVOICE_SERIES,
          folio: row.number,
          receiver: row.receiver,
          paymentMethod: row.paymentMethod,
          paymentForm: row.paymentForm,
          lines,
        })
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err
        // Un borrador que quedó allá sin saberlo no tiene efectos: se puede reintentar.
        return refuse(err.kind === 'unknown' ? 'No hubo respuesta de Facturapi. Inténtalo de nuevo.' : err.message)
      }
      const off = Math.abs(toHundredths(draft.total) - toHundredths(row.total))
      if (off > invoiceTotalTolerance(lines.length)) {
        await p.deleteDraft(draft.id).catch(() => {})
        return refuse(`La factura saldría por ${formatMoney(draft.total)} y la orden es de ${formatMoney(row.total)}: no se timbró`)
      }
      await repo.change(actor.workshopId, row.id, ['pending'], { providerId: draft.id, test: draft.test })

      try {
        const stamped = await p.stamp(draft.id)
        if (stamped.status === 'valid') return toInvoice(actor, await settle(actor, row, stamped))
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err
        // Se confirma cómo quedó: sin respuesta (o con un "ya estaba timbrada") puede que sí exista.
        const found = await p.get(draft.id).catch(() => null)
        if (found?.status === 'valid') return toInvoice(actor, await settle(actor, row, found))
        if (found && err.kind === 'rejected') {
          await p.deleteDraft(draft.id).catch(() => {})
          return refuse(err.message)
        }
      }
      return toInvoice(actor, await getRow(actor, row.id))
    },

    /** Vuelve a preguntar por una en proceso o con la cancelación en espera. */
    async refresh(actor: SessionUser, id: string): Promise<Invoice> {
      const row = await getRow(actor, id)
      try {
        if (row.status === 'pending') return await toInvoice(actor, await resolvePending(actor, row))
        if (row.status === 'cancel_pending') return await toInvoice(actor, await applyCancel(actor, row, await connected().refresh(row.providerId!), row.cancelMotive!))
      } catch (err) {
        if (err instanceof ProviderError) throw new BusinessError(502, `No se pudo revisar: ${err.message}`)
        throw err
      }
      return toInvoice(actor, row)
    },

    async cancel(actor: SessionUser, id: string, motive: CancelMotive): Promise<Invoice> {
      const p = connected()
      const row = await getRow(actor, id)
      if (row.status !== 'valid') {
        throw new BusinessError(409, row.status === 'cancelled' ? 'La factura ya está cancelada' : 'La factura no se puede cancelar en este momento')
      }
      let result: ProviderInvoice
      try {
        result = await p.cancel(row.providerId!, motive)
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err
        // Sin respuesta: se revisa cómo quedó antes de decir que no se pudo.
        const found = err.kind === 'unknown' ? await p.refresh(row.providerId!).catch(() => null) : null
        if (!found || (found.status === 'valid' && !found.cancelRequested)) throw new BusinessError(502, `No se canceló: ${err.message}`)
        result = found
      }
      return toInvoice(actor, await applyCancel(actor, row, result, motive))
    },

    async xml(actor: SessionUser, id: string) {
      const row = await getRow(actor, id)
      return { number: row.number, xml: await loadXml(actor, row) }
    },

    async pdf(actor: SessionUser, id: string) {
      const row = await getRow(actor, id)
      const [xml, document, [invoice]] = await Promise.all([loadXml(actor, row), orderDocument(actor, row.orderId), toInvoices(actor, [row])])
      const pdf = await renderInvoicePdf({
        cfdi: readCfdi(xml),
        number: row.number,
        createdBy: invoice!.createdBy.name,
        stampedAt: row.stampedAt!,
        test: row.test,
        cancelled: row.status === 'cancelled',
        document,
      })
      return { number: row.number, pdf }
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

  /** Deja la factura como contestó el SAT a la cancelación. */
  async function applyCancel(actor: SessionUser, row: InvoiceData, result: ProviderInvoice, motive: CancelMotive): Promise<InvoiceData> {
    const to = result.status === 'canceled' ? 'cancelled' : result.cancelRequested ? 'cancel_pending' : 'valid'
    if (to === row.status) return row
    return inTransaction(async (tx) => {
      const changed = await tx.repo.change(actor.workshopId, row.id, [row.status], {
        status: to,
        cancelMotive: to === 'valid' ? null : motive,
        ...(to === 'cancel_pending' ? { cancelledById: actor.id } : {}),
        ...(to === 'cancelled' ? { cancelledAt: now(), ...(row.status === 'valid' ? { cancelledById: actor.id } : {}) } : {}),
      })
      if (!changed) return (await tx.repo.get(actor.workshopId, row.id))!
      const outcome = to === 'cancelled' ? 'cancelled' : to === 'cancel_pending' ? 'requested' : 'rejected'
      await logEvent(tx, actor, row.orderId, { action: 'invoice_cancelled', data: { number: row.number, motive, result: outcome } })
      return changed
    })
  }

  /** El XML guardado; si no se pudo bajar al timbrar, se pide ahora y se guarda. */
  async function loadXml(actor: SessionUser, row: InvoiceData): Promise<string> {
    if (!row.uuid) throw new BusinessError(409, `${formatInvoiceNumber(row.number)} todavía no está timbrada`)
    const saved = await repo.getXml(actor.workshopId, row.id)
    if (saved) return saved
    try {
      const xml = await connected().xml(row.providerId!)
      await repo.change(actor.workshopId, row.id, [row.status], { xml })
      return xml
    } catch (err) {
      if (err instanceof ProviderError) throw new BusinessError(502, `No se pudo descargar la factura: ${err.message}`)
      throw err
    }
  }
}

export type InvoicesService = ReturnType<typeof createInvoicesService>

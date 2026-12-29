import type { CancelMotive, InvoiceStatus } from '@erp/shared'
import { BusinessError } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import { type InvoicingProvider, ProviderError, type ProviderInvoice } from './provider.ts'

/** Lo que tienen en común una factura y un complemento de pago guardados aquí. */
export type StampedRow = {
  id: string
  status: InvoiceStatus
  providerId: string | null
  uuid: string | null
  attemptedAt: Date
  cancelMotive: CancelMotive | null
}
export type StampChange = Partial<{
  status: InvoiceStatus
  providerId: string | null
  test: boolean
  uuid: string | null
  xml: string | null
  error: string | null
  stampedAt: Date
  cancelMotive: CancelMotive | null
  cancelledById: string
  cancelledAt: Date
}>
export type StampStore<Row, Extra = object> = {
  get: (workshopId: string, id: string) => Promise<Row | null>
  getXml: (workshopId: string, id: string) => Promise<string | null>
  /** Cambia el documento solo si sigue en alguno de los estados `from`; null si ya no estaba. */
  change: (workshopId: string, id: string, from: InvoiceStatus[], data: StampChange & Partial<Extra>) => Promise<Row | null>
}
export type CancelResult = 'cancelled' | 'requested' | 'rejected'

type Deps<Unit, Row, Extra> = {
  provider: InvoicingProvider | null
  store: (unit: Unit) => StampStore<Row, Extra>
  unit: Unit
  inTransaction: <T>(fn: (unit: Unit) => Promise<T>) => Promise<T>
  now: () => Date
  /** "FAC-000012", "CP-000012". */
  folio: (row: Row) => string
  /** Otros datos que se guardan de lo que quedó timbrado. */
  stamped?: (done: ProviderInvoice) => Partial<Extra>
  onIssued: (tx: Unit, actor: SessionUser, row: Row) => Promise<void>
  onCancelled: (tx: Unit, actor: SessionUser, row: Row, data: { motive: CancelMotive; result: CancelResult }) => Promise<void>
}

/** Lo que dura un intento: pasado este tiempo, un borrador sin timbrar ya no se va a timbrar solo. */
const ATTEMPT_MS = 10 * 60_000

/**
 * Timbrar, averiguar y cancelar un documento que ya está guardado con su folio.
 * Se manda como borrador, se revisa y solo entonces se timbra. Si se corta a la
 * mitad queda `pending` con el id del proveedor, y con él se averigua qué pasó:
 * nunca se timbra dos veces. Lo usan las facturas y los complementos de pago.
 */
export function createStamping<Unit, Row extends StampedRow, Extra = object>({
  provider,
  store,
  unit,
  inTransaction,
  now,
  folio,
  stamped,
  onIssued,
  onCancelled,
}: Deps<Unit, Row, Extra>) {
  const repo = store(unit)
  const reload = async (actor: SessionUser, row: Row) => (await repo.get(actor.workshopId, row.id))!

  function connected(): InvoicingProvider {
    if (!provider) throw new BusinessError(503, 'Todavía no se conecta Facturapi: pide que lo configuren')
    return provider
  }

  /** No se logró: el folio se queda para el siguiente intento. */
  async function fail(actor: SessionUser, row: Row, message: string) {
    await repo.change(actor.workshopId, row.id, ['pending'], { status: 'failed', error: message, providerId: null } as StampChange & Partial<Extra>)
  }

  /** Quedó timbrado: se guarda con su XML y se anota en el Historial. */
  async function settle(actor: SessionUser, row: Row, done: ProviderInvoice): Promise<Row> {
    // Sin el XML vale igual: se vuelve a pedir al descargarlo.
    const xml = await connected().xml(done.id).catch(() => null)
    return inTransaction(async (tx) => {
      const change = { status: 'valid', uuid: done.uuid, test: done.test, xml, error: null, stampedAt: now(), ...stamped?.(done) } as StampChange & Partial<Extra>
      const changed = await store(tx).change(actor.workshopId, row.id, ['pending'], change)
      if (!changed) return (await store(tx).get(actor.workshopId, row.id))!
      await onIssued(tx, actor, changed)
      return changed
    })
  }

  /** Averigua qué pasó con uno que quedó en proceso. */
  async function resolvePending(actor: SessionUser, row: Row): Promise<Row> {
    const p = connected()
    const old = now().getTime() - row.attemptedAt.getTime() > ATTEMPT_MS
    if (!row.providerId) {
      // Se cortó antes de tener borrador: no hay nada timbrado.
      if (old) await fail(actor, row, 'Se interrumpió antes de timbrarse')
      return reload(actor, row)
    }
    const found = await p.get(row.providerId)
    if (found.status === 'valid') return settle(actor, row, found)
    if (found.status === 'failed' || (found.status === 'draft' && old)) {
      // Se borra allá antes de soltarlo aquí: así ya no se puede timbrar después.
      await p.deleteDraft(found.id)
      await fail(actor, row, 'No llegó al SAT')
    }
    return reload(actor, row)
  }

  /** Lo deja como contestó el SAT a la cancelación. */
  async function applyCancel(actor: SessionUser, row: Row, answer: ProviderInvoice, motive: CancelMotive): Promise<Row> {
    const to = answer.status === 'canceled' ? 'cancelled' : answer.cancelRequested ? 'cancel_pending' : 'valid'
    if (to === row.status) return row
    return inTransaction(async (tx) => {
      const change = {
        status: to,
        cancelMotive: to === 'valid' ? null : motive,
        ...(to === 'cancel_pending' ? { cancelledById: actor.id } : {}),
        ...(to === 'cancelled' ? { cancelledAt: now(), ...(row.status === 'valid' ? { cancelledById: actor.id } : {}) } : {}),
      } as StampChange & Partial<Extra>
      const changed = await store(tx).change(actor.workshopId, row.id, [row.status], change)
      if (!changed) return (await store(tx).get(actor.workshopId, row.id))!
      await onCancelled(tx, actor, row, { motive, result: to === 'cancelled' ? 'cancelled' : to === 'cancel_pending' ? 'requested' : 'rejected' })
      return changed
    })
  }

  return {
    connected,

    /** Timbra el que se acaba de guardar. Si no se supo si quedó, lo devuelve `pending`. */
    async stamp(
      actor: SessionUser,
      row: Row,
      createDraft: (p: InvoicingProvider) => Promise<ProviderInvoice>,
      /** Por qué ese borrador no se debe timbrar; null si está bien. */
      problem: (draft: ProviderInvoice) => string | null = () => null,
    ): Promise<Row> {
      const p = connected()
      const refuse = async (message: string): Promise<never> => {
        await fail(actor, row, message)
        throw new BusinessError(422, message)
      }
      let draft: ProviderInvoice
      try {
        draft = await createDraft(p)
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err
        // Un borrador que quedó allá sin saberlo no tiene efectos: se puede reintentar.
        return refuse(err.kind === 'unknown' ? 'No hubo respuesta de Facturapi. Inténtalo de nuevo.' : err.message)
      }
      const wrong = problem(draft)
      if (wrong) {
        await p.deleteDraft(draft.id).catch(() => {})
        return refuse(wrong)
      }
      await repo.change(actor.workshopId, row.id, ['pending'], { providerId: draft.id, test: draft.test } as StampChange & Partial<Extra>)

      try {
        const done = await p.stamp(draft.id)
        if (done.status === 'valid') return await settle(actor, row, done)
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err
        // Se confirma cómo quedó: sin respuesta (o con un "ya estaba timbrada") puede que sí exista.
        const found = await p.get(draft.id).catch(() => null)
        if (found?.status === 'valid') return settle(actor, row, found)
        if (found && err.kind === 'rejected') {
          await p.deleteDraft(draft.id).catch(() => {})
          return refuse(err.message)
        }
      }
      return reload(actor, row)
    },

    /** Vuelve a preguntar por uno en proceso o con la cancelación en espera. */
    async refresh(actor: SessionUser, row: Row): Promise<Row> {
      try {
        if (row.status === 'pending') return await resolvePending(actor, row)
        if (row.status === 'cancel_pending') return await applyCancel(actor, row, await connected().refresh(row.providerId!), row.cancelMotive!)
      } catch (err) {
        if (err instanceof ProviderError) throw new BusinessError(502, `No se pudo revisar: ${err.message}`)
        throw err
      }
      return row
    },

    async cancel(actor: SessionUser, row: Row, motive: CancelMotive): Promise<Row> {
      const p = connected()
      if (row.status !== 'valid') {
        throw new BusinessError(409, row.status === 'cancelled' ? `${folio(row)} ya se canceló` : `${folio(row)} no se puede cancelar en este momento`)
      }
      let answer: ProviderInvoice
      try {
        answer = await p.cancel(row.providerId!, motive)
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err
        // Sin respuesta: se revisa cómo quedó antes de decir que no se pudo.
        const found = err.kind === 'unknown' ? await p.refresh(row.providerId!).catch(() => null) : null
        if (!found || (found.status === 'valid' && !found.cancelRequested)) throw new BusinessError(502, `No se canceló: ${err.message}`)
        answer = found
      }
      return applyCancel(actor, row, answer, motive)
    },

    /** El XML guardado; si no se pudo bajar al timbrar, se pide ahora y se guarda. */
    async xml(actor: SessionUser, row: Row): Promise<string> {
      if (!row.uuid) throw new BusinessError(409, `${folio(row)} todavía no se ha timbrado`)
      const saved = await repo.getXml(actor.workshopId, row.id)
      if (saved) return saved
      try {
        const xml = await connected().xml(row.providerId!)
        await repo.change(actor.workshopId, row.id, [row.status], { xml } as StampChange & Partial<Extra>)
        return xml
      } catch (err) {
        if (err instanceof ProviderError) throw new BusinessError(502, `No se pudo descargar: ${err.message}`)
        throw err
      }
    },
  }
}

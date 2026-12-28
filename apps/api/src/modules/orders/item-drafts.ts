import type { OrderItemDraftRow, ServiceOrderRow } from '@erp/db'
import { type DraftOrder, isOrderEditable, isQuoteEditable, type ItemDraft, type ItemDraftsInput } from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { UsersService } from '../users/service.ts'
import type { ServicesService } from '../services/service.ts'
import type { VehiclesService } from '../vehicles/service.ts'
import { logEvent, visible } from './access.ts'
import type { OrderUnit } from './service.ts'

type Deps = {
  unit: OrderUnit
  users: Pick<UsersService, 'getNames'>
  vehicles: Pick<VehiclesService, 'getMany'>
  packages: { get: ServicesService['getPackage'] }
  inTransaction: <T>(fn: (unit: OrderUnit) => Promise<T>) => Promise<T>
}

/** Lo que falta que el mostrador elija o descarte. */
export async function pendingDrafts(unit: OrderUnit, actor: SessionUser, orderIds: string[]) {
  return (await unit.work.drafts(actor.workshopId, orderIds)).filter((d) => d.dismissReason === null)
}

/** Con renglones sin elegir, la cotización (y lo que sale del almacén) estaría incompleta. */
export async function checkNoDrafts(unit: OrderUnit, actor: SessionUser, orderId: string, before: string) {
  const pending = await pendingDrafts(unit, actor, [orderId])
  if (pending.length) {
    const names = pending.map((d) => d.description).join(', ')
    throw new BusinessError(409, `${before}, falta elegir o quitar: ${names}`)
  }
}

/** Renglón pendiente de la orden, o error si alguien ya lo atendió. */
export async function openDraft(unit: OrderUnit, actor: SessionUser, orderId: string, draftId: string) {
  const draft = await unit.work.draft(actor.workshopId, orderId, draftId)
  if (!draft) throw notFound('Renglón')
  if (draft.orderItemId || draft.dismissReason !== null) throw new BusinessError(409, `${draft.description} ya se atendió`)
  return draft
}

/** Renglones genéricos de la orden: los pide el mecánico o salen de un paquete de servicio. */
export function createItemDrafts({ unit: base, users, vehicles, packages, inTransaction }: Deps) {
  function change(actor: SessionUser, id: string, fn: (unit: OrderUnit, order: ServiceOrderRow) => Promise<void>) {
    return inTransaction(async (unit) => {
      const order = visible(actor, await unit.repo.get(actor.workshopId, id, { lock: true }))
      if (!isOrderEditable(order.status) || !isQuoteEditable(order.status)) {
        throw new BusinessError(409, 'La orden ya está terminada: el mostrador debe regresarla a En proceso para agregar algo')
      }
      await fn(unit, order)
    })
  }

  async function toDrafts(actor: SessionUser, rows: OrderItemDraftRow[]): Promise<ItemDraft[]> {
    const names = new Map((await users.getNames(actor, [...new Set(rows.map((d) => d.authorId))])).map((u) => [u.id, u]))
    return rows.map((d) => ({
      id: d.id,
      kind: d.kind,
      description: d.description,
      quantity: d.quantity,
      author: names.get(d.authorId)!,
      packageName: d.packageName,
      dismissReason: d.dismissReason,
      createdAt: d.createdAt,
    }))
  }

  return {
    async itemDrafts(actor: SessionUser, id: string) {
      visible(actor, await base.repo.get(actor.workshopId, id))
      return toDrafts(actor, await base.work.drafts(actor.workshopId, [id]))
    },

    /** Pedidos en órdenes ya enviadas al cliente o autorizadas: no salen en Por cotizar. */
    async draftOrders(actor: SessionUser): Promise<DraftOrder[]> {
      const orders = (await base.repo.listByStatus(actor.workshopId, ['quote', 'approved', 'in_progress'])).filter(
        (o) => o.status !== 'quote' || o.quoteSentAt,
      )
      // Lo de un paquete lo agregó el propio mostrador: no hay nada que avisarle.
      const drafts = (await pendingDrafts(base, actor, orders.map((o) => o.id))).filter((d) => !d.packageName)
      const withDrafts = orders.filter((o) => drafts.some((d) => d.orderId === o.id))
      const [vs, all] = await Promise.all([vehicles.getMany(actor, withDrafts.map((o) => o.vehicleId)), toDrafts(actor, drafts)])
      const orderOf = new Map(drafts.map((d) => [d.id, d.orderId]))
      return withDrafts
        .map((o) => {
          const { make, model, year, plates } = vs.find((v) => v.id === o.vehicleId)!
          return { id: o.id, number: o.number, vehicle: { make, model, year, plates }, drafts: all.filter((d) => orderOf.get(d.id) === o.id) }
        })
        .sort((a, b) => a.drafts[0]!.createdAt.getTime() - b.drafts[0]!.createdAt.getTime())
    },

    async addDrafts(actor: SessionUser, id: string, { items }: ItemDraftsInput) {
      await change(actor, id, async (unit) => {
        await unit.work.addDrafts(items.map((i) => ({ ...i, workshopId: actor.workshopId, orderId: id, authorId: actor.id })))
        await logEvent(unit, actor, id, { action: 'drafts_added', data: { items } })
      })
    },

    async addPackage(actor: SessionUser, id: string, packageId: string) {
      const { name, items } = await packages.get(actor, packageId)
      await change(actor, id, async (unit) => {
        if ((await pendingDrafts(unit, actor, [id])).some((d) => d.packageName === name)) {
          throw new BusinessError(409, `${name} ya está en la orden: elige o quita lo que falta`)
        }
        await unit.work.addDrafts(
          items.map((i) => ({ ...i, packageName: name, workshopId: actor.workshopId, orderId: id, authorId: actor.id })),
        )
        await logEvent(unit, actor, id, { action: 'drafts_added', data: { items, package: name } })
      })
    },

    /** El mecánico quita lo que él pidió; el mostrador, lo de un paquete (lo del mecánico se descarta con motivo). */
    async removeDraft(actor: SessionUser, id: string, draftId: string) {
      await change(actor, id, async (unit) => {
        const draft = await openDraft(unit, actor, id, draftId)
        if (actor.role === 'mechanic' ? draft.authorId !== actor.id : !draft.packageName) {
          throw new BusinessError(403, 'No puedes quitar lo que pidió otra persona')
        }
        await unit.work.deleteDraft(actor.workshopId, draftId)
        await logEvent(unit, actor, id, { action: 'draft_removed', data: { description: draft.description, reason: null } })
      })
    },

    /** El mostrador decide no agregarlo; el mecánico ve por qué. */
    async dismissDraft(actor: SessionUser, id: string, draftId: string, reason: string) {
      await change(actor, id, async (unit) => {
        const draft = await openDraft(unit, actor, id, draftId)
        await unit.work.setDraft(actor.workshopId, draftId, { dismissReason: reason })
        await logEvent(unit, actor, id, { action: 'draft_removed', data: { description: draft.description, reason } })
      })
    },
  }
}

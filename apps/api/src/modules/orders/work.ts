import { randomUUID } from 'node:crypto'
import type { OrderWorkSessionRow, ServiceOrderRow } from '@erp/db'
import {
  type FloorOrder,
  formatOrderNumber,
  type InspectionInput,
  isWorkEditable,
  type OrderPhoto,
  type OrderStatus,
  type OrderWork,
  type PauseWorkInput,
  PHOTO_MAX_BYTES,
  type PhotoStage,
  PHOTOS_PER_ORDER,
  type VehicleVisit,
  type WorkStop,
  type WorkTimer,
} from '@erp/shared'
import { mexicoDay } from '../../lib/dates.ts'
import { BusinessError, notFound } from '../../lib/errors.ts'
import { imageType } from '../../lib/images.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { UsersService } from '../users/service.ts'
import type { VehiclesService } from '../vehicles/service.ts'
import { logEvent, visible } from './access.ts'
import type { PhotoStorage } from './photo-storage.ts'
import type { OrderUnit } from './service.ts'

/** Se quedó corriendo desde otro día: contar toda la noche sería falso. */
const isStale = (s: OrderWorkSessionRow, now = new Date()) => !s.endedAt && mexicoDay(s.startedAt) !== mexicoDay(now)

function toTimer(sessions: OrderWorkSessionRow[]): WorkTimer {
  const open = sessions.find((s) => !s.endedAt)
  const closed = sessions.filter((s) => s.endedAt)
  const last = closed.reduce<OrderWorkSessionRow | null>((a, b) => (!a || b.endedAt! > a.endedAt! ? b : a), null)
  return {
    runningSince: open?.startedAt ?? null,
    workedSeconds: Math.floor(closed.reduce((n, s) => n + (s.endedAt!.getTime() - s.startedAt.getTime()), 0) / 1000),
    stale: !!open && isStale(open),
    stop: !open && last ? { reason: last.endReason!, note: last.note, at: last.endedAt! } : null,
  }
}

/** Tiempo trabajado de varias órdenes. */
export async function workTimers(unit: OrderUnit, actor: SessionUser, orderIds: string[]): Promise<Map<string, WorkTimer>> {
  const rows = await unit.work.sessions(actor.workshopId, orderIds)
  return new Map(orderIds.map((id) => [id, toTimer(rows.filter((s) => s.orderId === id))]))
}

/** Empieza a contar en esta orden. Si el mecánico trabajaba en otra, esa se pausa sola. */
async function startTimer(unit: OrderUnit, actor: SessionUser, orderId: string) {
  await unit.work.lockMechanic(actor.id)
  const open = await unit.work.openByMechanic(actor.workshopId, actor.id)
  if (open?.orderId === orderId) return
  if (open) {
    if (isStale(open)) {
      const [other] = await unit.repo.numbers(actor.workshopId, [open.orderId])
      throw new BusinessError(
        409,
        `${other ? formatOrderNumber(other.number) : 'Otra orden'} se quedó corriendo desde otro día: ponla en pausa e indica a qué hora paraste`,
      )
    }
    await unit.work.stop(open.id, { endedAt: new Date(), endReason: 'switched', note: null })
    await logEvent(unit, actor, open.orderId, { action: 'work_timer', data: { step: 'paused', reason: 'switched', note: null } })
  }
  await unit.work.start(actor.workshopId, orderId, actor.id)
}

/** Detiene el tiempo de la orden, si corría. */
export async function stopTimer(unit: OrderUnit, actor: SessionUser, orderId: string, reason: WorkStop) {
  const open = await unit.work.openByOrder(actor.workshopId, orderId)
  if (!open) return
  if (actor.role === 'mechanic' && isStale(open)) {
    throw new BusinessError(409, 'El tiempo se quedó corriendo desde otro día: ponla en pausa e indica a qué hora paraste')
  }
  await unit.work.stop(open.id, { endedAt: new Date(), endReason: reason, note: null })
}

/** El tiempo sigue al estado: empieza cuando el mecánico la empieza y para al salir de En proceso. */
export async function timerOnStatus(unit: OrderUnit, actor: SessionUser, order: ServiceOrderRow, to: OrderStatus) {
  if (order.status === 'in_progress') {
    await stopTimer(unit, actor, order.id, to === 'finished' || to === 'delivered' ? 'finished' : 'moved')
  }
  if (to === 'in_progress' && actor.role === 'mechanic') await startTimer(unit, actor, order.id)
}

type Deps = {
  unit: OrderUnit
  users: Pick<UsersService, 'getNames'>
  vehicles: Pick<VehiclesService, 'getMany'>
  /** null = no hay dónde guardarlas. */
  photos: PhotoStorage | null
  inTransaction: <T>(fn: (unit: OrderUnit) => Promise<T>) => Promise<T>
}

/** Lo que el mecánico registra mientras trabaja, y cómo lo ve el mostrador. */
export function createOrderWork({ unit: base, users, vehicles, photos: storage, inTransaction }: Deps) {
  const w = (actor: SessionUser) => actor.workshopId

  /** Cambio sobre una orden abierta, con su fila bloqueada. */
  function change<T>(actor: SessionUser, id: string, fn: (unit: OrderUnit, order: ServiceOrderRow) => Promise<T>, { working = false } = {}) {
    return inTransaction(async (unit) => {
      const order = visible(actor, await unit.repo.get(w(actor), id, { lock: true }))
      if (!isWorkEditable(order.status)) throw new BusinessError(409, 'La orden ya está cerrada y no se puede editar')
      if (working && order.status !== 'in_progress') throw new BusinessError(409, 'La orden no está En proceso')
      return fn(unit, order)
    })
  }

  function photoStorage() {
    if (!storage) throw new BusinessError(503, 'Las fotos no están configuradas en el servidor')
    return storage
  }

  async function photosOf(actor: SessionUser, id: string): Promise<OrderPhoto[]> {
    const rows = await base.work.photos(w(actor), id)
    const names = new Map((await users.getNames(actor, [...new Set(rows.map((p) => p.authorId))])).map((u) => [u.id, u]))
    return rows.map((p) => ({ id: p.id, stage: p.stage, author: names.get(p.authorId)!, createdAt: p.createdAt }))
  }

  const entry = ({ point, result, note }: { point: string; result: 'good' | 'soon' | 'urgent'; note: string | null }) => ({ point, result, note })

  return {
    async orderWork(actor: SessionUser, id: string): Promise<OrderWork> {
      visible(actor, await base.repo.get(w(actor), id))
      const [timers, labor, inspection, photos] = await Promise.all([
        workTimers(base, actor, [id]),
        base.work.laborItems(w(actor), [id]),
        base.work.inspection(w(actor), [id]),
        photosOf(actor, id),
      ])
      return {
        timer: timers.get(id)!,
        tasks: labor.map((t) => ({ id: t.id, description: t.description, done: !!t.doneAt })),
        inspection: inspection.map(entry),
        photos,
      }
    },

    /** Órdenes en proceso: quién la trabaja, si está en pausa y cuánto lleva. */
    async floor(actor: SessionUser): Promise<FloorOrder[]> {
      const rows = await base.repo.listByStatus(w(actor), ['in_progress'])
      const ids = rows.map((r) => r.id)
      const [timers, labor, vs, names] = await Promise.all([
        workTimers(base, actor, ids),
        base.work.laborItems(w(actor), ids),
        vehicles.getMany(actor, rows.map((r) => r.vehicleId)),
        users.getNames(actor, rows.flatMap((r) => (r.mechanicId ? [r.mechanicId] : []))),
      ])
      return rows
        .map((r) => {
          const { make, model, year, plates } = vs.find((v) => v.id === r.vehicleId)!
          const tasks = labor.filter((t) => t.orderId === r.id)
          return {
            id: r.id,
            number: r.number,
            vehicle: { make, model, year, plates },
            mechanic: names.find((u) => u.id === r.mechanicId) ?? null,
            timer: timers.get(r.id)!,
            tasksDone: tasks.filter((t) => t.doneAt).length,
            tasksTotal: tasks.length,
          }
        })
        .sort((a, b) => a.number - b.number)
    },

    async resumeWork(actor: SessionUser, id: string) {
      await change(
        actor,
        id,
        async (unit) => {
          if ((await unit.work.openByOrder(w(actor), id))?.mechanicId === actor.id) return
          await startTimer(unit, actor, id)
          await logEvent(unit, actor, id, { action: 'work_timer', data: { step: 'resumed', reason: null, note: null } })
        },
        { working: true },
      )
    },

    async pauseWork(actor: SessionUser, id: string, { reason, note, stoppedAt }: PauseWorkInput) {
      await change(
        actor,
        id,
        async (unit) => {
          const open = await unit.work.openByOrder(w(actor), id)
          if (!open) throw new BusinessError(409, 'La orden ya estaba en pausa')
          const now = new Date()
          let endedAt = now
          if (isStale(open)) {
            const at = stoppedAt ? new Date(stoppedAt) : null
            const message = !at
              ? 'Indica a qué hora dejaste de trabajar'
              : at < open.startedAt || at > now
                ? 'La hora debe estar entre el inicio del trabajo y ahora'
                : null
            if (message) throw new BusinessError(400, message, { stoppedAt: [message] })
            endedAt = at!
          }
          await unit.work.stop(open.id, { endedAt, endReason: reason, note })
          await logEvent(unit, actor, id, { action: 'work_timer', data: { step: 'paused', reason, note } })
        },
        { working: true },
      )
    },

    async setTaskDone(actor: SessionUser, id: string, itemId: string, done: boolean) {
      await change(
        actor,
        id,
        async (unit) => {
          const item = await unit.repo.getItem(w(actor), id, itemId)
          if (!item || item.kind !== 'labor') throw notFound('Trabajo')
          if (!!item.doneAt === done) return
          await unit.work.setItemDone(w(actor), id, itemId, done ? new Date() : null)
          await logEvent(unit, actor, id, { action: 'task_done', data: { description: item.description, done } })
        },
        { working: true },
      )
    },

    async setInspection(actor: SessionUser, id: string, point: string, input: InspectionInput) {
      await change(actor, id, async (unit) => {
        const before = (await unit.work.inspection(w(actor), [id])).find((p) => p.point === point)
        const note = input.result ? input.note : null
        if ((before?.result ?? null) === input.result && (before?.note ?? null) === note) return
        await unit.work.setInspection(w(actor), id, point, { result: input.result, note })
        await logEvent(unit, actor, id, {
          action: 'inspection_updated',
          data: { point, from: before?.result ?? null, to: input.result, note },
        })
      })
    },

    async addPhoto(actor: SessionUser, id: string, stage: PhotoStage, data: Buffer) {
      const store = photoStorage()
      if (data.length > PHOTO_MAX_BYTES) throw new BusinessError(413, 'La foto debe pesar máximo 5 MB')
      const mimeType = imageType(data)
      if (!mimeType) throw new BusinessError(415, 'La foto debe ser JPG o PNG')
      // Antes de subirla: que la orden sea suya y siga abierta.
      await change(actor, id, async () => {})
      const storageKey = `${w(actor)}/orders/${id}/${randomUUID()}.${mimeType === 'image/png' ? 'png' : 'jpg'}`
      await store.put(storageKey, data, mimeType)
      try {
        await change(actor, id, async (unit) => {
          if ((await unit.work.photos(w(actor), id)).length >= PHOTOS_PER_ORDER) {
            throw new BusinessError(409, `La orden ya tiene ${PHOTOS_PER_ORDER} fotos`)
          }
          await unit.work.addPhoto({ workshopId: w(actor), orderId: id, authorId: actor.id, stage, storageKey, mimeType })
          await logEvent(unit, actor, id, { action: 'photo_added', data: { stage } })
        })
      } catch (err) {
        // No quedó registrada: que no se quede el archivo suelto.
        await store.remove(storageKey).catch((e: unknown) => console.error('No se pudo borrar la foto', storageKey, e))
        throw err
      }
    },

    async getPhoto(actor: SessionUser, id: string, photoId: string) {
      visible(actor, await base.repo.get(w(actor), id))
      const photo = await base.work.photo(w(actor), id, photoId)
      if (!photo) throw notFound('Foto')
      return { data: await photoStorage().get(photo.storageKey), mimeType: photo.mimeType }
    },

    /** La borra quien la tomó o el Administrador. */
    async removePhoto(actor: SessionUser, id: string, photoId: string) {
      const store = photoStorage()
      const key = await change(actor, id, async (unit) => {
        const photo = await unit.work.photo(w(actor), id, photoId)
        if (!photo) throw notFound('Foto')
        if (photo.authorId !== actor.id && actor.role !== 'admin') {
          throw new BusinessError(403, 'Solo quien tomó la foto o el Administrador puede borrarla')
        }
        await unit.work.deletePhoto(w(actor), photoId)
        await logEvent(unit, actor, id, { action: 'photo_removed', data: { stage: photo.stage } })
        return photo.storageKey
      })
      await store.remove(key).catch((e: unknown) => console.error('No se pudo borrar la foto', key, e))
    },

    /** Visitas anteriores del vehículo de la orden: qué se le hizo, sin precios ni cliente. */
    async vehicleVisits(actor: SessionUser, id: string): Promise<VehicleVisit[]> {
      const order = visible(actor, await base.repo.get(w(actor), id))
      const rows = await base.work.visits(w(actor), order.vehicleId, id)
      const ids = rows.map((r) => r.id)
      const [items, inspection] = await Promise.all([base.work.itemsOf(w(actor), ids), base.work.inspection(w(actor), ids)])
      return rows.map((r) => ({
        id: r.id,
        number: r.number,
        status: r.status,
        date: r.createdAt,
        mileage: r.mileage,
        reason: r.reason,
        diagnosis: r.diagnosis,
        items: items
          .filter((i) => i.orderId === r.id)
          .map(({ kind, laborMode, description, quantity }) => ({ kind, laborMode, description, quantity })),
        warnings: inspection.filter((p) => p.orderId === r.id && p.result !== 'good').map(entry),
      }))
    },
  }
}

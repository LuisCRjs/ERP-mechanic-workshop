import type { ServiceOrderRow } from '@erp/db'
import {
  type CreateOrderInput,
  isOrderEditable,
  type Order,
  ORDERS_PER_PAGE,
  parseOrderNumber,
  type SearchOrdersInput,
  type UpdateOrderInput,
  type VehicleChoice,
} from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { CustomersService } from '../customers/service.ts'
import type { UsersService } from '../users/service.ts'
import type { VehiclesService } from '../vehicles/service.ts'
import type { OrdersRepo } from './repo.ts'

/** Con filtro por vehículo o cliente se muestra todo su historial en una sola página. */
const HISTORY_LIMIT = 200
/** Máximo de vehículos/clientes que una búsqueda de texto considera. */
const MATCH_LIMIT = 500

/** Servicios que participan en una recepción, ligados a una misma conexión. */
export type ReceptionUnit = { repo: OrdersRepo; customers: CustomersService; vehicles: VehiclesService }

type Deps = ReceptionUnit & {
  users: UsersService
  /** Corre `fn` con servicios ligados a una transacción: o se guarda todo o nada. */
  inTransaction: <T>(fn: (unit: ReceptionUnit) => Promise<T>) => Promise<T>
}

/** Reubica los errores por campo de otro módulo bajo la ruta del formulario de recepción. */
function moveFields(err: unknown, rename: (field: string) => string): never {
  if (err instanceof BusinessError && err.fields) {
    throw new BusinessError(
      err.status,
      err.message,
      Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [rename(k), v])),
    )
  }
  throw err
}

/** Da de alta (si hace falta) el dueño y el vehículo; devuelve el vehículo de la orden. */
async function resolveVehicle(actor: SessionUser, choice: VehicleChoice, { customers, vehicles }: ReceptionUnit) {
  if (choice.mode === 'existing') {
    return vehicles.get(actor, choice.id).catch((err: unknown) => {
      if (err instanceof BusinessError && err.status === 404) {
        throw new BusinessError(400, 'Vehículo no encontrado', { vehicle: ['Vehículo no encontrado'] })
      }
      throw err
    })
  }
  const { owner, ...data } = choice.data
  const customerId =
    owner.mode === 'existing'
      ? owner.id
      : (
          await customers
            .create(actor, owner.data)
            .catch((err: unknown) => moveFields(err, (f) => `vehicle.data.owner.data.${f}`))
        ).id
  return vehicles
    .create(actor, { ...data, customerId })
    .catch((err: unknown) =>
      moveFields(err, (f) => (f === 'customerId' ? 'vehicle.data.owner.id' : `vehicle.data.${f}`)),
    )
}

/**
 * Las órdenes guardan ids de cliente, vehículo y usuario; los datos para mostrarlos
 * se piden a los servicios de esos módulos (este módulo no lee sus tablas).
 */
export function createOrdersService({ repo, customers, vehicles, users, inTransaction }: Deps) {
  async function toOrders(actor: SessionUser, rows: ServiceOrderRow[]): Promise<Order[]> {
    if (rows.length === 0) return []
    const [cs, vs, us] = await Promise.all([
      customers.getMany(actor, rows.map((r) => r.customerId)),
      vehicles.getMany(actor, rows.map((r) => r.vehicleId)),
      users.getNames(actor, rows.map((r) => r.receivedById)),
    ])
    const customerById = new Map(cs.map((c) => [c.id, c]))
    const vehicleById = new Map(vs.map((v) => [v.id, v]))
    const userById = new Map(us.map((u) => [u.id, u]))
    return rows.map((r) => {
      const c = customerById.get(r.customerId)!
      const v = vehicleById.get(r.vehicleId)!
      const u = userById.get(r.receivedById)!
      return {
        id: r.id,
        number: r.number,
        status: r.status,
        customerId: r.customerId,
        customer: { id: c.id, name: c.name, phone: c.phone },
        vehicleId: r.vehicleId,
        vehicle: { id: v.id, make: v.make, model: v.model, year: v.year, plates: v.plates },
        mileage: r.mileage,
        fuelLevel: r.fuelLevel,
        reason: r.reason,
        belongings: r.belongings,
        otherBelongings: r.otherBelongings,
        damageNotes: r.damageNotes,
        receivedBy: { id: u.id, name: u.name },
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }
    })
  }

  async function getRow(actor: SessionUser, id: string) {
    const row = await repo.get(actor.workshopId, id)
    if (!row) throw notFound('Orden')
    return row
  }

  return {
    async search(actor: SessionUser, { q, status, page = 1, vehicleId, customerId }: SearchOrdersInput) {
      const perPage = vehicleId || customerId ? HISTORY_LIMIT : ORDERS_PER_PAGE
      let match
      if (q) {
        const [vehicleIds, customerIds] = await Promise.all([
          vehicles.searchIds(actor, q, MATCH_LIMIT),
          customers.searchIds(actor, q, MATCH_LIMIT),
        ])
        match = { number: parseOrderNumber(q), vehicleIds, customerIds }
      }
      const { items, total } = await repo.search(actor.workshopId, {
        status,
        vehicleId,
        customerId,
        match,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      return { items: await toOrders(actor, items), total, page, perPage }
    },

    async get(actor: SessionUser, id: string) {
      const [order] = await toOrders(actor, [await getRow(actor, id)])
      return order!
    },

    /**
     * Recibe el vehículo: la orden nace en `reception` y a nombre del dueño actual
     * del vehículo. Si el vehículo o su dueño son nuevos, se dan de alta en la misma transacción.
     */
    async create(actor: SessionUser, { vehicle: choice, ...data }: CreateOrderInput) {
      const row = await inTransaction(async (unit) => {
        const vehicle = await resolveVehicle(actor, choice, unit)
        return unit.repo.create(actor.workshopId, {
          ...data,
          vehicleId: vehicle.id,
          customerId: vehicle.customerId,
          receivedById: actor.id,
        })
      })
      const [order] = await toOrders(actor, [row])
      return order!
    },

    /** Corrige los datos de recepción. No se permite si la orden ya está cerrada. */
    async update(actor: SessionUser, id: string, data: UpdateOrderInput) {
      const current = await getRow(actor, id)
      if (!isOrderEditable(current.status)) {
        throw new BusinessError(409, 'La orden ya está cerrada y no se puede editar')
      }
      const row = await repo.update(actor.workshopId, id, data)
      if (!row) throw notFound('Orden')
      const [order] = await toOrders(actor, [row])
      return order!
    },
  }
}

export type OrdersService = ReturnType<typeof createOrdersService>

import type { VehicleRow } from '@erp/db'
import {
  type Customer,
  type ResolveModelInput,
  type SearchVehiclesInput,
  type Vehicle,
  type VehicleInput,
  VEHICLES_PER_PAGE,
} from '@erp/shared'
import { BusinessError, notFound, uniqueViolation } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { CustomersService } from '../customers/service.ts'
import type { VehiclesRepo } from './repo.ts'

/** Con filtro por cliente se muestran todos sus vehículos en una sola página. */
const PER_CUSTOMER_LIMIT = 200

function toVehicle(v: VehicleRow, owner: Pick<Customer, 'id' | 'name' | 'phone'>): Vehicle {
  return {
    id: v.id,
    customerId: v.customerId,
    customer: { id: owner.id, name: owner.name, phone: owner.phone },
    makeId: v.makeId,
    modelId: v.modelId,
    plates: v.plates,
    vin: v.vin,
    make: v.make,
    model: v.model,
    year: v.year,
    color: v.color,
    engine: v.engine,
    notes: v.notes,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
  }
}

/** Traduce los índices únicos de placas y VIN a errores por campo. */
function translateDuplicate(err: unknown): never {
  const constraint = uniqueViolation(err)
  if (constraint === 'vehicles_workshop_id_plates_unique') {
    throw new BusinessError(409, 'Ya existe un vehículo con esas placas', {
      plates: ['Ya existe un vehículo con esas placas'],
    })
  }
  if (constraint === 'vehicles_workshop_id_vin_unique') {
    throw new BusinessError(409, 'Ya existe un vehículo con ese VIN', { vin: ['Ya existe un vehículo con ese VIN'] })
  }
  throw err
}

export function createVehiclesService({ repo, customers }: { repo: VehiclesRepo; customers: CustomersService }) {
  /** El dueño se obtiene del servicio de clientes: este módulo no lee su tabla. */
  async function withOwners(actor: SessionUser, rows: VehicleRow[]) {
    const owners = new Map(
      (await customers.getMany(actor, rows.map((r) => r.customerId))).map((c) => [c.id, c]),
    )
    return rows.map((r) => toVehicle(r, owners.get(r.customerId)!))
  }

  /** El cliente debe existir en el taller; si no, error en el campo. */
  async function ownerOf(actor: SessionUser, customerId: string) {
    const [owner] = await customers.getMany(actor, [customerId])
    if (!owner) throw new BusinessError(400, 'Cliente no encontrado', { customerId: ['Cliente no encontrado'] })
    return owner
  }

  /** Liga marca y modelo al catálogo (o los da de alta) y usa su nombre guardado: "nissan" → "Nissan". */
  async function resolveModel(actor: Pick<SessionUser, 'workshopId'>, { make, model }: ResolveModelInput) {
    const m = await repo.findOrCreateMake(actor.workshopId, make)
    const mo = await repo.findOrCreateModel(actor.workshopId, m.id, model)
    return { make: { id: m.id, name: m.name }, model: { id: mo.id, makeId: m.id, makeName: m.name, name: mo.name } }
  }

  async function withCatalog(actor: SessionUser, data: VehicleInput) {
    const { make, model } = await resolveModel(actor, data)
    return { ...data, make: make.name, model: model.name, makeId: make.id, modelId: model.id }
  }

  return {
    resolveModel,

    async listMakes(actor: Pick<SessionUser, 'workshopId'>) {
      return repo.listMakes(actor.workshopId)
    },

    async listModels(actor: Pick<SessionUser, 'workshopId'>, opts: { makeId?: string; ids?: string[] }) {
      return repo.listModels(actor.workshopId, opts)
    },

    async search(actor: SessionUser, { q, page = 1, customerId }: SearchVehiclesInput) {
      const perPage = customerId ? PER_CUSTOMER_LIMIT : VEHICLES_PER_PAGE
      const { items, total } = await repo.search(actor.workshopId, {
        q: q || undefined,
        customerId,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      return { items: await withOwners(actor, items), total, page, perPage }
    },

    /** Lo usará el módulo de órdenes para validar el vehículo. */
    async get(actor: SessionUser, id: string) {
      const row = await repo.get(actor.workshopId, id)
      if (!row) throw notFound('Vehículo')
      const [vehicle] = await withOwners(actor, [row])
      return vehicle!
    },

    /** Varios vehículos por id, con su dueño actual. Ignora los que no existen. */
    async getMany(actor: SessionUser, ids: string[]) {
      return withOwners(actor, await repo.getMany(actor.workshopId, [...new Set(ids)]))
    },

    /** Ids de los vehículos que coinciden con la búsqueda (placas, VIN, marca, modelo…). */
    async searchIds(actor: SessionUser, q: string, limit: number) {
      return repo.searchIds(actor.workshopId, q, limit)
    },

    /** Vehículos de un modelo (id y año): para saber qué refacciones se le han puesto a ese modelo. */
    async listByModel(actor: SessionUser, modelId: string) {
      return repo.listByModel(actor.workshopId, modelId)
    },

    async create(actor: SessionUser, data: VehicleInput) {
      const owner = await ownerOf(actor, data.customerId)
      const row = await repo.create(actor.workshopId, await withCatalog(actor, data)).catch(translateDuplicate)
      return toVehicle(row, owner)
    },

    /** Cambiar `customerId` reasigna el vehículo a su nuevo dueño. */
    async update(actor: SessionUser, id: string, data: VehicleInput) {
      const owner = await ownerOf(actor, data.customerId)
      const row = await repo.update(actor.workshopId, id, await withCatalog(actor, data)).catch(translateDuplicate)
      if (!row) throw notFound('Vehículo')
      return toVehicle(row, owner)
    },
  }
}

export type VehiclesService = ReturnType<typeof createVehiclesService>

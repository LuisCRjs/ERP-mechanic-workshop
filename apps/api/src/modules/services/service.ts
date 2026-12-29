import type { ServiceRow } from '@erp/db'
import {
  type Category,
  type CategoryInput,
  formatServiceCode,
  type SearchServicesInput,
  type Service,
  SERVICE_SAT_UNIT_KEY,
  type ServiceInput,
  type ServicePackage,
  type ServicePackageInput,
  SERVICES_PER_PAGE,
  can,
} from '@erp/shared'
import { BusinessError, notFound, uniqueViolation } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { ServicesRepo } from './repo.ts'

/** Catálogo de servicios (mano de obra). */

function translateDuplicate(err: unknown): never {
  const constraint = uniqueViolation(err)
  if (constraint === 'services_workshop_id_code_unique') {
    throw new BusinessError(409, 'Ya existe un servicio con ese código', { code: ['Ya existe un servicio con ese código'] })
  }
  if (constraint === 'service_categories_workshop_id_name_unique') {
    throw new BusinessError(409, 'Ya existe esa categoría', { name: ['Ya existe esa categoría'] })
  }
  if (constraint === 'service_packages_workshop_id_name_unique') {
    throw new BusinessError(409, 'Ya existe un paquete con ese nombre', { name: ['Ya existe un paquete con ese nombre'] })
  }
  throw err
}

const toPackage = ({ id, name, items }: ServicePackage): ServicePackage => ({ id, name, items })

const toCategory = (c: { id: string; name: string; satProductKey: string | null }): Category => ({
  id: c.id,
  name: c.name,
  satProductKey: c.satProductKey,
})

function toService(row: { service: ServiceRow; categoryName: string | null }, showPrices: boolean): Service {
  const s = row.service
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    category: s.categoryId ? { id: s.categoryId, name: row.categoryName ?? '' } : null,
    laborMode: s.laborMode,
    price: showPrices ? s.price : null,
    hours: s.hours,
    satProductKey: s.satProductKey,
    satUnitKey: s.satUnitKey,
    active: s.active,
    notes: s.notes,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }
}

export function createServicesService({
  repo,
  inTransaction,
}: {
  repo: ServicesRepo
  inTransaction: <T>(fn: (repo: ServicesRepo) => Promise<T>) => Promise<T>
}) {
  async function get(actor: SessionUser, id: string) {
    const [row] = await repo.getMany(actor.workshopId, [id])
    if (!row) throw notFound('Servicio')
    return toService(row, can(actor.role, 'prices.see'))
  }

  /** Valida la categoría y completa código y claves SAT por defecto. */
  async function prepare(actor: SessionUser, tx: ServicesRepo, input: ServiceInput, currentCode: string | null) {
    const category = input.categoryId ? await tx.getCategory(actor.workshopId, input.categoryId) : null
    if (input.categoryId && !category) {
      throw new BusinessError(400, 'Categoría no encontrada', { categoryId: ['Categoría no encontrada'] })
    }
    let code = input.code ?? currentCode
    while (!code) {
      const candidate = formatServiceCode(await tx.nextNumber(actor.workshopId))
      if (!(await tx.codeExists(actor.workshopId, candidate))) code = candidate
    }
    return {
      ...input,
      code,
      satUnitKey: input.satUnitKey ?? SERVICE_SAT_UNIT_KEY,
      satProductKey: input.satProductKey ?? category?.satProductKey ?? null,
    }
  }

  return {
    async listCategories(actor: SessionUser) {
      return (await repo.listCategories(actor.workshopId)).map(toCategory)
    },

    async createCategory(actor: SessionUser, data: CategoryInput) {
      return toCategory(await repo.createCategory(actor.workshopId, data).catch(translateDuplicate))
    },

    async updateCategory(actor: SessionUser, id: string, data: CategoryInput) {
      const row = await repo.updateCategory(actor.workshopId, id, data).catch(translateDuplicate)
      if (!row) throw notFound('Categoría')
      return toCategory(row)
    },

    async listPackages(actor: SessionUser) {
      return (await repo.listPackages(actor.workshopId)).map(toPackage)
    },

    /** También lo usa el módulo de órdenes para agregarlo a una orden. */
    async getPackage(actor: SessionUser, id: string) {
      const row = await repo.getPackage(actor.workshopId, id)
      if (!row) throw notFound('Paquete')
      return toPackage(row)
    },

    async createPackage(actor: SessionUser, data: ServicePackageInput) {
      return toPackage(await repo.createPackage(actor.workshopId, data).catch(translateDuplicate))
    },

    async updatePackage(actor: SessionUser, id: string, data: ServicePackageInput) {
      const row = await repo.updatePackage(actor.workshopId, id, data).catch(translateDuplicate)
      if (!row) throw notFound('Paquete')
      return toPackage(row)
    },

    async deletePackage(actor: SessionUser, id: string) {
      if (!(await repo.deletePackage(actor.workshopId, id))) throw notFound('Paquete')
    },

    async search(actor: SessionUser, { q, page = 1, categoryId, active = true }: SearchServicesInput) {
      const perPage = SERVICES_PER_PAGE
      const { items, total } = await repo.search(actor.workshopId, {
        q: q || undefined,
        categoryId,
        active,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      const show = can(actor.role, 'prices.see')
      return { items: items.map((r) => toService(r, show)), total, page, perPage }
    },

    get,

    /** Varios servicios por id. Lo usa el módulo de órdenes para validar partidas. */
    async getMany(actor: SessionUser, ids: string[]) {
      const rows = await repo.getMany(actor.workshopId, [...new Set(ids)])
      return rows.map((r) => toService(r, can(actor.role, 'prices.see')))
    },

    async create(actor: SessionUser, input: ServiceInput) {
      const row = await inTransaction(async (tx) =>
        tx.insert(actor.workshopId, await prepare(actor, tx, input, null)).catch(translateDuplicate),
      )
      return get(actor, row.id)
    },

    async update(actor: SessionUser, id: string, input: ServiceInput) {
      await inTransaction(async (tx) => {
        const [current] = await tx.getMany(actor.workshopId, [id])
        if (!current) throw notFound('Servicio')
        await tx.update(actor.workshopId, id, await prepare(actor, tx, input, current.service.code)).catch(translateDuplicate)
      })
      return get(actor, id)
    },
  }
}

/** Claves del SAT de los servicios, para facturarlos (sobre la conexión que se le dé). */
export const createServiceSatKeys = (repo: Pick<ServicesRepo, 'satKeys'>) => ({
  get: (actor: SessionUser, ids: string[]) => repo.satKeys(actor.workshopId, [...new Set(ids)]),
})
export type ServiceSatKeys = ReturnType<typeof createServiceSatKeys>

export type ServicesService = ReturnType<typeof createServicesService>

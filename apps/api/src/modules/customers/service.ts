import type { CustomerRow } from '@erp/db'
import { type SearchCustomersInput, type Customer, CUSTOMERS_PER_PAGE, type CustomerInput } from '@erp/shared'
import { BusinessError, notFound } from '../../lib/errors.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { CustomersRepo } from './repo.ts'

function toCustomer(f: CustomerRow): Customer {
  return {
    id: f.id,
    name: f.name,
    phone: f.phone,
    email: f.email,
    rfc: f.rfc,
    address: f.address,
    notes: f.notes,
    priceListId: f.priceListId,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  }
}

type Deps = {
  repo: CustomersRepo
  /** Listas de precios del taller (módulo de inventario), para validar la del cliente. */
  priceLists: (actor: SessionUser) => Promise<{ id: string }[]>
}

export function createCustomersService({ repo, priceLists }: Deps) {
  async function checkPriceList(actor: SessionUser, data: CustomerInput) {
    if (data.priceListId && !(await priceLists(actor)).some((l) => l.id === data.priceListId)) {
      throw new BusinessError(400, 'Lista de precios no encontrada', { priceListId: ['Lista de precios no encontrada'] })
    }
  }

  return {
    async search(actor: SessionUser, { q, page = 1 }: SearchCustomersInput) {
      const perPage = CUSTOMERS_PER_PAGE
      const { items, total } = await repo.search(actor.workshopId, {
        q: q || undefined,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      return { items: items.map(toCustomer), total, page, perPage }
    },

    /** Lo usarán otros módulos (vehículos, órdenes) para validar que el cliente existe. */
    async get(actor: Pick<SessionUser, 'workshopId'>, id: string) {
      const row = await repo.get(actor.workshopId, id)
      if (!row) throw notFound('Cliente')
      return toCustomer(row)
    },

    /** Varios clientes por id (para mostrar el dueño en listas de otros módulos). Ignora los que no existen. */
    async getMany(actor: Pick<SessionUser, 'workshopId'>, ids: string[]) {
      const rows = await repo.getMany(actor.workshopId, [...new Set(ids)])
      return rows.map(toCustomer)
    },

    /** Ids de los clientes que coinciden con la búsqueda (para que otros módulos filtren por cliente). */
    async searchIds(actor: Pick<SessionUser, 'workshopId'>, q: string, limit: number) {
      return repo.searchIds(actor.workshopId, q, limit)
    },

    async create(actor: SessionUser, data: CustomerInput) {
      await checkPriceList(actor, data)
      return toCustomer(await repo.create(actor.workshopId, data))
    },

    async update(actor: SessionUser, id: string, data: CustomerInput) {
      await checkPriceList(actor, data)
      const row = await repo.update(actor.workshopId, id, data)
      if (!row) throw notFound('Cliente')
      return toCustomer(row)
    },
  }
}

export type CustomersService = ReturnType<typeof createCustomersService>

import { type BrandInput, canManageInventory, type CategoryInput, type PriceListInput } from '@erp/shared'
import { notFound } from '../../lib/errors.ts'
import { fieldError, toBrand, toCategory, toPriceList, translateDuplicate } from './helpers.ts'
import type { SessionUser } from '../../middleware/auth.ts'
import type { InventoryContext } from './context.ts'

/** Catálogos auxiliares: marcas, categorías y listas de precios. */
export function createCatalogs(ctx: InventoryContext) {
  const { repo, inTransaction } = ctx

  return {
    async listBrands(actor: SessionUser) {
      return (await repo.listBrands(actor.workshopId)).map(toBrand)
    },

    /** Recepción y Caja dan de alta marcas; la prioridad solo la pone el Administrador. */
    async createBrand(actor: SessionUser, data: BrandInput) {
      const priority = canManageInventory(actor.role) ? data.priority : 0
      return toBrand(await repo.createBrand(actor.workshopId, { ...data, priority }).catch(translateDuplicate))
    },

    async updateBrand(actor: SessionUser, id: string, data: BrandInput) {
      return inTransaction(async (unit) => {
        const row = await unit.repo.updateBrand(actor.workshopId, id, data).catch(translateDuplicate)
        if (!row) throw notFound('Marca')
        await unit.repo.refreshSearchText(actor.workshopId, { brandId: id })
        return toBrand(row)
      })
    },

    async listCategories(actor: SessionUser) {
      return (await repo.listCategories(actor.workshopId)).map(toCategory)
    },

    async createCategory(actor: SessionUser, data: CategoryInput) {
      return toCategory(await repo.createCategory(actor.workshopId, data).catch(translateDuplicate))
    },

    async updateCategory(actor: SessionUser, id: string, data: CategoryInput) {
      return inTransaction(async (unit) => {
        const row = await unit.repo.updateCategory(actor.workshopId, id, data).catch(translateDuplicate)
        if (!row) throw notFound('Categoría')
        await unit.repo.refreshSearchText(actor.workshopId, { categoryId: id })
        return toCategory(row)
      })
    },

    async listPriceLists(actor: SessionUser) {
      return (await repo.listPriceLists(actor.workshopId)).map(toPriceList)
    },

    /** Lista nueva: todas las refacciones reciben precio con el margen por defecto. */
    async createPriceList(actor: SessionUser, data: PriceListInput) {
      return inTransaction(async (unit) => {
        if (data.isDefault) await unit.repo.clearDefaultPriceList(actor.workshopId, null)
        const row = await unit.repo.createPriceList(actor.workshopId, data).catch(translateDuplicate)
        await unit.repo.fillPricesForList(actor.workshopId, row.id, row.defaultMarginPercent)
        return toPriceList(row)
      })
    },

    /** Cambiar el margen por defecto no toca los precios de las refacciones existentes. */
    async updatePriceList(actor: SessionUser, id: string, data: PriceListInput) {
      return inTransaction(async (unit) => {
        const current = (await unit.repo.listPriceLists(actor.workshopId)).find((l) => l.id === id)
        if (!current) throw notFound('Lista de precios')
        if (current.isDefault && !data.isDefault) {
          throw fieldError('isDefault', 'Siempre debe haber una lista por defecto: marca otra como predeterminada')
        }
        if (data.isDefault && !data.active) throw fieldError('active', 'La lista por defecto no se puede desactivar')
        if (data.isDefault) await unit.repo.clearDefaultPriceList(actor.workshopId, id)
        const row = await unit.repo.updatePriceList(actor.workshopId, id, data).catch(translateDuplicate)
        return toPriceList(row!)
      })
    },
  }
}

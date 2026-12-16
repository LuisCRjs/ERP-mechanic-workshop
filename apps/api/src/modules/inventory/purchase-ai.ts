import { canSeePrices, type PartProposals, type ProposePartsInput, type PurchaseDocument, SUGGESTED_PART_CATEGORIES } from '@erp/shared'
import type { SessionUser } from '../../middleware/auth.ts'
import { toSummary } from './helpers.ts'
import type { InventoryContext } from './context.ts'

/**
 * Captura de facturas con IA: leer el PDF y proponer qué es cada concepto que
 * no se reconoció, ligando la propuesta a las marcas, categorías y refacciones
 * que ya están en el catálogo. Nada se guarda aquí: el usuario confirma en la entrada.
 */
export function createPurchaseAi(ctx: InventoryContext) {
  const { repo, ai, defaultPriceList } = ctx

  return {
    async readInvoicePdf(_actor: SessionUser, pdf: Uint8Array): Promise<PurchaseDocument> {
      return ai.readInvoicePdf(pdf)
    },

    async proposeParts(actor: SessionUser, input: ProposePartsInput): Promise<PartProposals> {
      const w = actor.workshopId
      const [brands, categories] = await Promise.all([repo.listBrands(w), repo.listCategories(w)])
      const own = categories.map((c) => c.name)
      const ownKeys = new Set(own.map((c) => c.toLowerCase()))
      const choices = [...own, ...SUGGESTED_PART_CATEGORIES.filter((c) => !ownKeys.has(c.toLowerCase()))]
      const proposals = await ai.proposeLines({ issuer: input.issuer, lines: input.lines, categories: choices })

      // Si el número propuesto ya es de una refacción del catálogo (única), es esa.
      const existingIds = await Promise.all(
        proposals.map(async (p) => {
          if (p.kind !== 'part' || !p.partNumber) return null
          const found = await repo.findByCodeOrNumber(w, p.partNumber)
          return found.length === 1 ? found[0]!.id : null
        }),
      )
      const listId = (await defaultPriceList(w)).id
      const ids = [...new Set(existingIds.filter((id): id is string => id !== null))]
      const summaries = new Map((await repo.getPartSummaries(w, ids, listId)).map((r) => [r.part.id, toSummary(r, canSeePrices(actor.role))]))

      const byName = <T extends { id: string; name: string }>(rows: T[], name: string | null) =>
        name ? (rows.find((r) => r.name.toLowerCase() === name.toLowerCase())?.id ?? null) : null
      return {
        proposals: proposals.map((p, i) => ({
          ...p,
          brandId: byName(brands, p.brandName),
          categoryId: byName(categories, p.categoryName),
          existingPart: existingIds[i] ? (summaries.get(existingIds[i]!) ?? null) : null,
        })),
      }
    },
  }
}

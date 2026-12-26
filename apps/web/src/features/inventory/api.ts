import {
  type CfdiMatchInput,
  cfdiMatchSchema,
  type AdjustmentInput,
  type BrandInput,
  brandSchema,
  type CategoryInput,
  categorySchema,
  type CreatePartInput,
  type PartApplicationInput,
  type PartsForVehicleQuery,
  importResultSchema,
  partApplicationSchema,
  type PartInput,
  partListSchema,
  partSchema,
  partSummarySchema,
  type PriceListInput,
  priceListSchema,
  type ReceiptInput,
  receiptListSchema,
  receiptSchema,
  type SearchPartsInput,
  type SearchReceiptsInput,
  stockMovementListSchema,
  vehiclePartSchema,
  partProposalsSchema,
  type ProposePartsInput,
  purchaseDocumentSchema,
} from '@erp/shared'
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const inventoryKeys = {
  all: ['inventory'] as const,
  brands: ['inventory', 'brands'] as const,
  categories: ['inventory', 'categories'] as const,
  priceLists: ['inventory', 'price-lists'] as const,
  parts: ['inventory', 'parts'] as const,
  receipts: ['inventory', 'receipts'] as const,
}

export const brandsQueryOptions = queryOptions({
  queryKey: inventoryKeys.brands,
  queryFn: async () => brandSchema.array().parse((await api.get('/inventory/brands')).data),
})

export const categoriesQueryOptions = queryOptions({
  queryKey: inventoryKeys.categories,
  queryFn: async () => categorySchema.array().parse((await api.get('/inventory/categories')).data),
})

export const priceListsQueryOptions = queryOptions({
  queryKey: inventoryKeys.priceLists,
  queryFn: async () => priceListSchema.array().parse((await api.get('/inventory/price-lists')).data),
})

export function partsQueryOptions(params: SearchPartsInput) {
  return queryOptions({
    queryKey: [...inventoryKeys.parts, 'search', params],
    queryFn: async () => partListSchema.parse((await api.get('/inventory/parts', { params })).data),
    placeholderData: keepPreviousData,
  })
}

export function partQueryOptions(id: string) {
  return queryOptions({
    queryKey: [...inventoryKeys.parts, 'detail', id],
    queryFn: async () => partSchema.parse((await api.get(`/inventory/parts/${id}`)).data),
  })
}

export function equivalentsQueryOptions(id: string, priceListId?: string | null) {
  return queryOptions({
    queryKey: [...inventoryKeys.parts, 'equivalents', id, priceListId ?? null],
    queryFn: async () =>
      partSummarySchema
        .array()
        .parse((await api.get(`/inventory/parts/${id}/equivalents`, { params: { priceListId: priceListId ?? undefined } })).data),
  })
}

export function movementsQueryOptions(id: string, page: number) {
  return queryOptions({
    queryKey: [...inventoryKeys.parts, 'movements', id, page],
    queryFn: async () => stockMovementListSchema.parse((await api.get(`/inventory/parts/${id}/movements`, { params: { page } })).data),
    placeholderData: keepPreviousData,
  })
}

export function receiptsQueryOptions(params: SearchReceiptsInput) {
  return queryOptions({
    queryKey: [...inventoryKeys.receipts, 'search', params],
    queryFn: async () => receiptListSchema.parse((await api.get('/inventory/receipts', { params })).data),
    placeholderData: keepPreviousData,
  })
}

export function receiptQueryOptions(id: string) {
  return queryOptions({
    queryKey: [...inventoryKeys.receipts, 'detail', id],
    queryFn: async () => receiptSchema.parse((await api.get(`/inventory/receipts/${id}`)).data),
  })
}

/** Toda escritura del inventario invalida todo el inventario: existencias, costos y precios se mueven juntos. */
function useInventoryMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      // Las existencias cambian qué piezas les faltan a las órdenes (`ordersKeys.parts`).
      void qc.invalidateQueries({ queryKey: ['orders', 'parts'] })
      return qc.invalidateQueries({ queryKey: inventoryKeys.all })
    },
  })
}

export const useSavePart = () =>
  useInventoryMutation(async ({ id, data }: { id?: string; data: PartInput | CreatePartInput }) =>
    partSchema.parse((id ? await api.put(`/inventory/parts/${id}`, data) : await api.post('/inventory/parts', data)).data),
  )

export const useAdjustStock = (id: string) =>
  useInventoryMutation(async (data: AdjustmentInput) => partSchema.parse((await api.post(`/inventory/parts/${id}/adjustments`, data)).data))

export const useSaveBrand = () =>
  useInventoryMutation(async ({ id, data }: { id?: string; data: BrandInput }) =>
    brandSchema.parse((id ? await api.put(`/inventory/brands/${id}`, data) : await api.post('/inventory/brands', data)).data),
  )

export const useSaveCategory = () =>
  useInventoryMutation(async ({ id, data }: { id?: string; data: CategoryInput }) =>
    categorySchema.parse(
      (id ? await api.put(`/inventory/categories/${id}`, data) : await api.post('/inventory/categories', data)).data,
    ),
  )

export const useSavePriceList = () =>
  useInventoryMutation(async ({ id, data }: { id?: string; data: PriceListInput }) =>
    priceListSchema.parse(
      (id ? await api.put(`/inventory/price-lists/${id}`, data) : await api.post('/inventory/price-lists', data)).data,
    ),
  )

export const useSaveReceipt = () =>
  useInventoryMutation(async ({ id, data }: { id?: string; data: ReceiptInput }) =>
    receiptSchema.parse((id ? await api.put(`/inventory/receipts/${id}`, data) : await api.post('/inventory/receipts', data)).data),
  )

export const useDeleteReceipt = () =>
  useInventoryMutation(async (id: string) => {
    await api.delete(`/inventory/receipts/${id}`)
  })

export const useApplyReceipt = () =>
  useInventoryMutation(async (id: string) => receiptSchema.parse((await api.post(`/inventory/receipts/${id}/apply`)).data))

export const useCancelReceipt = () =>
  useInventoryMutation(async ({ id, reason }: { id: string; reason: string }) =>
    receiptSchema.parse((await api.post(`/inventory/receipts/${id}/cancel`, { reason })).data),
  )

export function applicationsQueryOptions(partId: string) {
  return queryOptions({
    queryKey: [...inventoryKeys.parts, 'applications', partId],
    queryFn: async () => partApplicationSchema.array().parse((await api.get(`/inventory/parts/${partId}/applications`)).data),
  })
}

/** Refacciones para un vehículo (registrado, o modelo y año): capturadas y sus equivalentes. */
export function partsForVehicleQueryOptions(query: PartsForVehicleQuery) {
  return queryOptions({
    queryKey: [...inventoryKeys.parts, 'for-vehicle', query],
    queryFn: async () => vehiclePartSchema.array().parse((await api.get('/inventory/parts/for-vehicle', { params: query })).data),
  })
}

export async function fetchPart(id: string) {
  return partSchema.parse((await api.get(`/inventory/parts/${id}`)).data)
}

export async function fetchEquivalents(id: string) {
  return partSummarySchema.array().parse((await api.get(`/inventory/parts/${id}/equivalents`)).data)
}

/** Refacciones que ya tienen ese número (para preguntar si son equivalentes). */
export async function partsByNumber(number: string, excludeId?: string) {
  const { data } = await api.get('/inventory/parts/by-number', { params: { number, excludeId } })
  return partSummarySchema.array().parse(data)
}

export const useAddApplication = () =>
  useInventoryMutation(async ({ partId, data }: { partId: string; data: PartApplicationInput }) =>
    partApplicationSchema.array().parse((await api.post(`/inventory/parts/${partId}/applications`, data)).data),
  )

export const useRemoveApplication = () =>
  useInventoryMutation(async ({ partId, id }: { partId: string; id: string }) =>
    partApplicationSchema.array().parse((await api.delete(`/inventory/parts/${partId}/applications/${id}`)).data),
  )

export const useLinkEquivalents = () =>
  useInventoryMutation(async (partIds: string[]) => {
    await api.post('/inventory/parts/equivalents', { partIds })
  })

export const useUnlinkEquivalent = () =>
  useInventoryMutation(async ({ id, otherId }: { id: string; otherId: string }) => {
    await api.delete(`/inventory/parts/${id}/equivalents/${otherId}`)
  })

export const useImport = (kind: 'applications' | 'equivalences') =>
  useInventoryMutation(async (rows: unknown[]) => importResultSchema.parse((await api.post(`/inventory/parts/import/${kind}`, { rows })).data))

/** Reconoce proveedor y refacciones del XML de una factura. */
export async function matchCfdi(data: CfdiMatchInput) {
  return cfdiMatchSchema.parse((await api.post('/inventory/receipts/cfdi-match', data)).data)
}

/** Lee el PDF de una factura con IA (misma forma que el XML). */
export async function readInvoicePdf(file: File) {
  const form = new FormData()
  form.set('file', file)
  return purchaseDocumentSchema.parse((await api.post('/inventory/receipts/read-pdf', form)).data)
}

/** Propuesta de la IA para los conceptos que no se reconocieron. */
export async function proposeParts(data: ProposePartsInput) {
  return partProposalsSchema.parse((await api.post('/inventory/receipts/propose', data)).data).proposals
}

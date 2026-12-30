import { type SatProductKind, satProductSchema, satUnitSchema } from '@erp/shared'
import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'

export type SatCatalog = SatProductKind | 'unit'
export interface SatOption {
  key: string
  name: string
}

/** Busca en los catálogos del SAT con palabras del taller o con la clave. No cambian: se piden una vez. */
export const satOptionsQueryOptions = (catalog: SatCatalog, q: string) =>
  queryOptions({
    queryKey: ['sat', catalog, q],
    queryFn: async (): Promise<SatOption[]> =>
      catalog === 'unit'
        ? satUnitSchema.array().parse((await api.get('/sat/units', { params: { q } })).data)
        : satProductSchema.array().parse((await api.get('/sat/products', { params: { q, kind: catalog } })).data),
    enabled: catalog === 'unit' || q.length >= 2,
    staleTime: Number.POSITIVE_INFINITY,
  })

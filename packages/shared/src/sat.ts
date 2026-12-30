import { z } from 'zod'

/* Catálogos del SAT para elegir las claves con las que se factura. */

export const satProductSchema = z.object({ key: z.string(), name: z.string() })
export type SatProduct = z.infer<typeof satProductSchema>

export const satUnitSchema = z.object({ key: z.string(), name: z.string(), symbol: z.string().nullable() })
export type SatUnit = z.infer<typeof satUnitSchema>

/** Qué se está dando de alta: cambia lo que sale primero. */
export const SAT_PRODUCT_KINDS = ['part', 'labor'] as const
export type SatProductKind = (typeof SAT_PRODUCT_KINDS)[number]

export const searchSatProductsSchema = z.object({
  /** Palabras ("balata delantera") o el principio de la clave ("2517"). */
  q: z.string().trim().min(2, 'Escribe al menos 2 letras').max(200),
  kind: z.enum(SAT_PRODUCT_KINDS).default('part'),
})
export type SearchSatProductsInput = z.output<typeof searchSatProductsSchema>

export const searchSatUnitsSchema = z.object({ q: z.string().trim().max(100).default('') })

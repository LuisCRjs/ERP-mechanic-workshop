import { z } from 'zod'
import { decimalSchema } from './money.ts'
import { type ItemKind, itemKindSchema } from './quotes.ts'

/*
 * Lo que el mecánico pide para la orden, en genérico ("Filtro de aceite × 1").
 * El mostrador lo cambia por el producto real del catálogo, que es la partida.
 */

/** Lo más pedido, para agregarlo con un toque. Lo demás se escribe. */
export const COMMON_DRAFTS: Record<ItemKind, readonly string[]> = {
  part: [
    'Filtro de aceite', 'Filtro de aire', 'Filtro de cabina', 'Filtro de gasolina', 'Aceite de motor', 'Bujías',
    'Balatas delanteras', 'Balatas traseras', 'Discos de freno', 'Líquido de frenos', 'Anticongelante', 'Amortiguadores',
    'Banda de accesorios', 'Batería', 'Llantas',
  ],
  labor: [
    'Cambio de aceite y filtros', 'Afinación', 'Cambio de balatas delanteras', 'Cambio de balatas traseras', 'Purga de frenos',
    'Cambio de amortiguadores', 'Alineación y balanceo', 'Diagnóstico con escáner',
  ],
}

export const itemDraftInputSchema = z.object({
  kind: itemKindSchema,
  description: z.string().trim().min(1, 'Escribe qué se necesita').max(200, 'Máximo 200 caracteres'),
  quantity: decimalSchema({ required: 'Escribe la cantidad', invalid: 'Cantidad inválida', max: 99_999, allowZero: false }),
})
export const itemDraftsInputSchema = z.object({
  items: itemDraftInputSchema.array().min(1, 'Agrega al menos un renglón').max(40, 'Máximo 40 renglones'),
})
export type ItemDraftsFormValues = z.input<typeof itemDraftsInputSchema>
export type ItemDraftsInput = z.output<typeof itemDraftsInputSchema>

export const dismissDraftSchema = z.object({
  reason: z.string().trim().min(1, 'Escribe el motivo').max(300, 'Máximo 300 caracteres'),
})
export type DismissDraftInput = z.output<typeof dismissDraftSchema>

/** Renglón que todavía no es partida: espera al mostrador, o este decidió no agregarlo. */
export const itemDraftSchema = z.object({
  id: z.uuid(),
  kind: itemKindSchema,
  description: z.string(),
  quantity: z.string(),
  author: z.object({ id: z.uuid(), name: z.string() }),
  /** Paquete de servicio del que salió; null si lo pidió el mecánico. */
  packageName: z.string().nullable(),
  /** null = espera al mostrador. */
  dismissReason: z.string().nullable(),
  createdAt: z.coerce.date(),
})
export type ItemDraft = z.infer<typeof itemDraftSchema>

/** Pedido hecho después de cotizar: el mostrador no lo vería en Por cotizar. */
export const draftOrderSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  vehicle: z.object({ make: z.string(), model: z.string(), year: z.number().int().nullable(), plates: z.string().nullable() }),
  drafts: itemDraftSchema.array(),
})
export type DraftOrder = z.infer<typeof draftOrderSchema>

/**
 * Búsqueda en el catálogo para algo pedido en genérico. El catálogo busca cada
 * palabra como parte del texto: en singular y sin "de" encuentra más
 * ("Discos de freno" → "Disco freno", que también está en "Discos de frenos").
 */
export const draftSearch = (description: string) =>
  description
    .split(/\s+/)
    .filter((w) => w && !['de', 'del', 'la', 'el', 'para', 'con', 'y'].includes(w.toLowerCase()))
    .map((w) => (/^\p{L}{4,}$/u.test(w) ? w.replace(/(?<=[^aeiouáéíóú])es$|s$/iu, '') : w))
    .join(' ')

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * ¿El nombre del catálogo es lo que se pidió? Deben estar todas las palabras y
 * empezar igual: "Aceite" no es "Filtro de aceite".
 */
export function matchesDraft(description: string, name: string) {
  const words = plain(draftSearch(description)).split(' ').filter(Boolean)
  const target = plain(name)
  return words.length > 0 && target.startsWith(words[0]!) && words.every((w) => target.includes(w))
}

type Suggestable = { name: string; category: { name: string } | null; stock: string; price: string | null }

/** De las refacciones que le quedan al vehículo, la que conviene proponer: primero una con existencia suficiente. */
export function suggestPart<P extends Suggestable>(draft: { description: string; quantity: string }, parts: P[]): P | null {
  const found = parts.filter(
    (p) => p.price !== null && (matchesDraft(draft.description, p.name) || (p.category !== null && matchesDraft(draft.description, p.category.name))),
  )
  return found.find((p) => Number(p.stock) >= Number(draft.quantity)) ?? found[0] ?? null
}

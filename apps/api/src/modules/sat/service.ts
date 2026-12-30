import type { SatProduct, SatProductKind, SatUnit, SearchSatProductsInput } from '@erp/shared'
import type { SatRepo } from './repo.ts'
import { LABOR_FALLBACK, VOCABULARY } from './vocabulary.ts'

const LIMIT = 30
const MAX_WORDS = 8
const SKIP = new Set('a al con de del el en la las los o para por sin un una y'.split(' '))

/** Palabras sin acentos, artículos ni plurales: "Balatas de freno" → balata, freno. */
export function wordsOf(text: string): string[] {
  const plain = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  const words = (plain.match(/[a-z0-9]+/g) ?? []).filter((w) => !SKIP.has(w))
  return [...new Set(words.map(singular))].slice(0, MAX_WORDS)
}
/** Suficiente para comparar con el vocabulario; la búsqueda usa las raíces de Postgres. */
const singular = (w: string) =>
  // Terminan en s sin ser plurales.
  w === 'arnes' ? w : w.length > 4 && /[^aeiou]es$/.test(w) ? (/(ch|qu|t|g|c|bl|br|fr)es$/.test(w) ? w.slice(0, -1) : w.slice(0, -2)) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w

/** Claves que el taller conoce por esas palabras; primero la que coincide con más. */
export function knownKeys(words: string[], kind: SatProductKind): string[] {
  const has = new Set(words)
  const found = Object.entries(VOCABULARY[kind])
    .map(([phrase, key]) => ({ key, words: phrase.split(' ') }))
    .filter((e) => e.words.every((w) => has.has(w)))
    // Con las mismas palabras, la que se escribió primero: "bomba de agua para radiador" es una bomba.
    .sort((a, b) => b.words.length - a.words.length || words.indexOf(a.words[0]!) - words.indexOf(b.words[0]!))
  return [...new Set(found.map((e) => e.key))]
}

/** Catálogos del SAT: se busca con las palabras del taller y siempre se contesta con claves que existen. */
export function createSatService({ repo }: { repo: SatRepo }) {
  return {
    async products({ q, kind }: SearchSatProductsInput): Promise<SatProduct[]> {
      if (/^\d+$/.test(q)) return repo.productsByPrefix(q, LIMIT)
      const words = wordsOf(q)
      const known = knownKeys(words, kind)
      const wanted = kind === 'labor' ? [...known, ...LABOR_FALLBACK] : known
      const [first, found] = await Promise.all([repo.productsByKey(wanted), words.length ? repo.searchProducts(words, kind, LIMIT) : []])
      const byKey = new Map([...first, ...found].map((p) => [p.key, p]))
      const order = [...wanted, ...found.map((p) => p.key)]
      return [...new Set(order)].flatMap((k) => byKey.get(k) ?? []).slice(0, LIMIT)
    },

    units: (q: string): Promise<SatUnit[]> => repo.searchUnits(q, LIMIT),
  }
}
export type SatService = ReturnType<typeof createSatService>

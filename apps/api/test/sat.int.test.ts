import { fileURLToPath } from 'node:url'
import { eq, satCatalogVersion, satProducts, sql } from '@erp/db'
import { loadSatCatalog } from '@erp/db/testing'
import { afterAll, describe, expect, it } from 'vitest'
import { createSatRepo } from '../src/modules/sat/repo.ts'
import { createSatService, knownKeys, wordsOf } from '../src/modules/sat/service.ts'
import { LABOR_FALLBACK, VOCABULARY } from '../src/modules/sat/vocabulary.ts'
import { createTestEnv } from './helpers.ts'

const env = await createTestEnv()
const { db } = env
const repo = createSatRepo(db)
const sat = createSatService({ repo })
const first = async (q: string, kind: 'part' | 'labor' = 'part') => (await sat.products({ q, kind }))[0]?.key

afterAll(() => env.close())

describe('catálogos del SAT', () => {
  it('se cargan completos, una sola vez por versión', async () => {
    const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(satProducts)
    expect(count!.n).toBeGreaterThan(50_000)
    const file = fileURLToPath(new URL('../../../packages/db/data/sat-catalog.tsv.gz', import.meta.url))
    const [version] = await db.select().from(satCatalogVersion)
    // Con la misma versión no toca nada; con otra, los reemplaza.
    await db.delete(satProducts).where(eq(satProducts.key, '01010101'))
    await loadSatCatalog(db, file)
    expect(await repo.productsByKey(['01010101'])).toEqual([])
    await db.update(satCatalogVersion).set({ version: '20200101' })
    await loadSatCatalog(db, file)
    expect(await repo.productsByKey(['01010101'])).toHaveLength(1)
    expect(await db.select().from(satCatalogVersion)).toEqual([version])
  })

  it('todas las claves del vocabulario del taller existen', async () => {
    const keys = [...new Set([...Object.values(VOCABULARY.part), ...Object.values(VOCABULARY.labor), ...LABOR_FALLBACK])]
    const found = (await repo.productsByKey(keys)).map((p) => p.key)
    expect(keys.filter((k) => !found.includes(k))).toEqual([])
    // Las palabras se comparan ya sin plurales ni acentos: si no, nunca coincidirían.
    for (const phrase of Object.values(VOCABULARY).flatMap((v) => Object.keys(v))) expect(wordsOf(phrase).join(' ')).toBe(phrase)
  })

  it('entiende cómo se dice en el taller', async () => {
    expect(await first('Balatas delanteras')).toBe('25171713')
    expect(await first('Balatas de tambor')).toBe('25171712')
    expect(await first('Filtro de aceite')).toBe('40161504')
    expect(await first('BUJÍAS iridium')).toBe('26101732')
    expect(await first('Bomba de agua para radiador')).toBe('40151510')
    expect(await first('Mofle')).toBe('25173702')
    expect(knownKeys(wordsOf('Amortiguadores traseros'), 'part')).toEqual(['25172004'])
  })

  it('en mano de obra van primero los servicios', async () => {
    expect(await first('Hojalatería y pintura', 'labor')).toBe('78181501')
    expect(await first('Cambio de aceite y filtro', 'labor')).toBe('78181503')
    expect(await first('Cambio de balatas', 'labor')).toBe('78181507')
  })

  it('busca lo que no está en el vocabulario, a medio escribir y por clave', async () => {
    expect(await first('termostato')).toBe('41112209')
    expect((await sat.products({ q: 'anticongel', kind: 'part' })).map((p) => p.key)).toContain('15121807')
    expect((await sat.products({ q: '2517', kind: 'part' })).every((p) => p.key.startsWith('2517'))).toBe(true)
    expect(await sat.products({ q: "xyzzy' | & :*", kind: 'part' })).toEqual([])
    expect(await sat.products({ q: '% _ --', kind: 'part' })).toEqual([])
  })

  it('unidades: sin buscar salen las del taller', async () => {
    expect((await sat.units('')).map((u) => u.key)).toEqual(expect.arrayContaining(['H87', 'LTR', 'E48']))
    expect((await sat.units('l'))[0]!.key).toBe('LTR')
    expect((await sat.units('CAJA'))[0]!.key).toBe('XBX')
  })

  it('pide sesión', async () => {
    expect((await env.app.request('/api/sat/products?q=filtro')).status).toBe(401)
  })
})

import { expect, it } from 'vitest'
import { draftSearch, matchesDraft, suggestPart } from './item-drafts.ts'

it('busca lo pedido en singular y sin conectores', () => {
  expect(['Bujías', 'Discos de freno', 'Amortiguadores', 'Filtro de aceite', 'Balero 6205-2RS', 'Gas'].map(draftSearch)).toEqual([
    'Bujía', 'Disco freno', 'Amortiguador', 'Filtro aceite', 'Balero 6205-2RS', 'Gas',
  ])
})

it('propone la refacción que corresponde, primero con existencia', () => {
  expect(matchesDraft('Aceite de motor', 'ACEITE motor 5W30')).toBe(true)
  expect(matchesDraft('Aceite', 'Filtro de aceite')).toBe(false)
  expect(matchesDraft('Bujías', 'Bujia NGK')).toBe(true)
  const part = (name: string, stock: string, price: string | null = '10.00', category: string | null = null) => ({
    name, stock, price, category: category ? { name: category } : null,
  })
  const parts = [part('Filtro de aire', '5'), part('Filtro de aceite A', '0'), part('Filtro de aceite B', '2'), part('GP-1', '9', '5.00', 'Balatas traseras')]
  expect(suggestPart({ description: 'Filtro de aceite', quantity: '1' }, parts)?.name).toBe('Filtro de aceite B')
  expect(suggestPart({ description: 'Filtro de aceite', quantity: '3' }, parts)?.name).toBe('Filtro de aceite A')
  expect(suggestPart({ description: 'Balatas traseras', quantity: '1' }, parts)?.name).toBe('GP-1')
  expect(suggestPart({ description: 'Bujías', quantity: '1' }, parts)).toBeNull()
})

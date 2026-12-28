import { expect, it } from 'vitest'
import { draftSearch } from './item-drafts.ts'

it('busca lo pedido en singular y sin conectores', () => {
  expect(['Bujías', 'Discos de freno', 'Amortiguadores', 'Filtro de aceite', 'Balero 6205-2RS', 'Gas'].map(draftSearch)).toEqual([
    'Bujía', 'Disco freno', 'Amortiguador', 'Filtro aceite', 'Balero 6205-2RS', 'Gas',
  ])
})

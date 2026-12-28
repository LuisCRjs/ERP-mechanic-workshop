import { describe, expect, it } from 'vitest'
import { allocatePart, type PartNeed } from './allocation.ts'

const need = (itemId: string, n: number, extra: Partial<PartNeed> = {}): PartNeed => ({
  itemId, need: n, arrivedCaptured: 0, arrivedUncaptured: 0, ordered: 0, ...extra,
})

describe('allocatePart', () => {
  it('la primera orden aprobada aparta la existencia', () => {
    expect(allocatePart(1000, [need('a', 1000), need('b', 1000)])).toMatchObject([
      { fromStock: 1000, missing: 0 },
      { fromStock: 0, missing: 1000 },
    ])
  })
  it('completa con lo que hay y pide el resto', () => {
    expect(allocatePart(1000, [need('a', 4000)])).toMatchObject([{ fromStock: 1000, missing: 3000 }])
  })
  it('lo que llegó para una orden no se lo lleva otra aprobada antes', () => {
    expect(allocatePart(1000, [need('a', 1000), need('b', 1000, { arrivedCaptured: 1000 })])).toMatchObject([
      { fromStock: 0, missing: 1000 },
      { arrived: 1000, missing: 0 },
    ])
  })
  it('lo que llegó sin capturar no está en la existencia', () => {
    expect(allocatePart(1000, [need('a', 1000, { arrivedUncaptured: 1000 }), need('b', 1000)])).toMatchObject([
      { arrived: 1000, fromStock: 0 },
      { fromStock: 1000, missing: 0 },
    ])
  })
  it('suma lo instalado sin capturar y descuenta lo que no quedó; negativa cuenta como cero', () => {
    expect(allocatePart(-1000, [need('a', 1000)])).toMatchObject([{ missing: 1000 }])
    expect(allocatePart(-1000, [need('a', 1000)], { owed: 2000 })).toMatchObject([{ fromStock: 1000 }])
    expect(allocatePart(1000, [need('a', 1000)], { blocked: 1000 })).toMatchObject([{ missing: 1000 }])
  })
})

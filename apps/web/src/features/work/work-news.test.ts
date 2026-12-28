import { describe, expect, it } from 'vitest'
import { type SeenOrder, workNews } from './work-news'

const o = (status: SeenOrder['status'], missingParts: number | null = null): SeenOrder => ({ status, missingParts })

describe('workNews', () => {
  it('avisa lo que le toca al mecánico', () => {
    expect(workNews(undefined, o('reception'))).toBe('Nueva')
    expect(workNews(o('quote'), o('approved', 1))).toBe('Autorizada')
    expect(workNews(o('finished'), o('in_progress', 0))).toBe('Regresó a trabajo')
    expect(workNews(o('quote'), o('diagnosis'))).toBe('Regresó a diagnóstico')
    expect(workNews(o('approved', 2), o('approved', 1))).toBe('Llegó una pieza')
    expect(workNews(o('in_progress', 1), o('in_progress', 0))).toBe('Ya están todas sus piezas')
  })
  it('calla lo demás', () => {
    expect(workNews(o('approved', 1), o('approved', 1))).toBeNull()
    expect(workNews(o('approved', 0), o('approved', 1))).toBeNull()
    expect(workNews(o('in_progress', 0), o('finished'))).toBeNull()
  })
})

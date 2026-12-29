import { describe, expect, it } from 'vitest'
import { daysBetween, dueText } from './dates'

describe('vencimientos', () => {
  it('cuenta días de calendario, también al cambiar de año', () => {
    expect(daysBetween('2026-12-28', '2027-01-05')).toBe(8)
    expect(daysBetween('2026-12-28', '2026-12-24')).toBe(-4)
  })
  it('dice cuándo vence con palabras', () => {
    const now = '2026-12-28'
    expect(dueText('2026-12-24', now)).toBe('Venció hace 4 días')
    expect(dueText('2026-12-27', now)).toBe('Venció ayer')
    expect(dueText('2026-12-28', now)).toBe('Vence hoy')
    expect(dueText('2026-12-29', now)).toBe('Vence mañana')
    expect(dueText('2027-01-05', now)).toBe('Vence en 8 días')
  })
})

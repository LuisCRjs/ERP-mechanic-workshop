import { describe, expect, it } from 'vitest'
import { formatWorked, INSPECTION_AREAS, INSPECTION_POINTS, pauseWorkSchema, workedSeconds } from './work-tracking.ts'

describe('tiempo de trabajo', () => {
  it('suma los periodos terminados y el actual', () => {
    const since = new Date('2026-12-26T10:00:00Z')
    const timer = { runningSince: since, workedSeconds: 600, stale: false, stop: null }
    expect(workedSeconds(timer, new Date('2026-12-26T10:05:00Z'))).toBe(900)
    // El reloj del celular puede ir atrasado.
    expect(workedSeconds(timer, new Date('2026-12-26T09:00:00Z'))).toBe(600)
    expect(workedSeconds({ ...timer, runningSince: null }, new Date())).toBe(600)
  })
  it('da formato', () => {
    expect([59, 60, 3600, 4800].map(formatWorked)).toEqual(['0 min', '1 min', '1 h', '1 h 20 min'])
  })
  it('pide escribir el motivo si es otro', () => {
    expect(pauseWorkSchema.safeParse({ reason: 'other', note: '  ' }).success).toBe(false)
    expect(pauseWorkSchema.safeParse({ reason: 'break', note: '' }).success).toBe(true)
  })
})

it('los puntos de revisión no se repiten entre áreas', () => {
  expect(INSPECTION_POINTS).toHaveLength(INSPECTION_AREAS.reduce((n, a) => n + Object.keys(a.points).length, 0))
})

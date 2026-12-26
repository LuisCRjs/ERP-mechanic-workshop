import { describe, expect, it } from 'vitest'
import { ORDER_STATUSES } from './orders.ts'
import { pendingKind, pendingSince } from './pending-orders.ts'

describe('pendientes', () => {
  it('cotización sin enviar, enviada y terminada; lo demás no espera al mostrador', () => {
    const sent = new Date()
    const mechanic = { id: 'x', name: 'Juan' }
    expect(pendingKind({ status: 'quote', quoteSentAt: null, mechanic })).toBe('to_quote')
    expect(pendingKind({ status: 'quote', quoteSentAt: sent, mechanic })).toBe('awaiting_approval')
    const kinds = ORDER_STATUSES.filter((s) => s !== 'quote').map((status) => [status, pendingKind({ status, quoteSentAt: null, mechanic })])
    expect(kinds.filter(([, k]) => k)).toEqual([['finished', 'to_deliver']])
  })
  it('sin mecánico, espera que se le asigne en los estados de trabajo', () => {
    const statuses = ORDER_STATUSES.filter((status) => pendingKind({ status, quoteSentAt: null, mechanic: null }) === 'unassigned')
    expect(statuses).toEqual(['reception', 'diagnosis', 'approved', 'in_progress'])
  })
  it('la espera se cuenta desde el envío o desde el cambio de estado', () => {
    const [a, b] = [new Date(1), new Date(2)]
    expect(pendingSince({ quoteSentAt: null, statusChangedAt: a })).toBe(a)
    expect(pendingSince({ quoteSentAt: b, statusChangedAt: a })).toBe(b)
  })
})

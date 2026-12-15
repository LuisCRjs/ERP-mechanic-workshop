import { describe, expect, it } from 'vitest'
import { diffFields } from './order-history.ts'
import { changeOrderStatusSchema, reopenTarget, statusChanges } from './order-status.ts'

const at = (status: Parameters<typeof statusChanges>[0]['status'], statusBeforeCancel = null) => ({
  status,
  statusBeforeCancel,
})

describe('statusChanges', () => {
  it('en recepción avanza a cualquier paso siguiente y se puede cancelar, sin regresar', () => {
    const changes = statusChanges(at('reception'), 'reception')
    expect(changes.filter((c) => c.kind === 'forward').map((c) => c.to)).toEqual([
      'diagnosis',
      'quote',
      'approved',
      'in_progress',
      'finished',
      'delivered',
    ])
    expect(changes.some((c) => c.kind === 'back')).toBe(false)
    expect(changes.at(-1)).toEqual({ to: 'cancelled', kind: 'cancel', reasonRequired: true })
  })

  it('regresa solo un paso', () => {
    const back = statusChanges(at('approved'), 'cashier').filter((c) => c.kind === 'back')
    expect(back).toEqual([{ to: 'quote', kind: 'back', reasonRequired: false }])
  })

  it('terminada solo avanza a entregada', () => {
    const forward = statusChanges(at('finished'), 'admin').filter((c) => c.kind === 'forward')
    expect(forward.map((c) => c.to)).toEqual(['delivered'])
  })

  it('solo el administrador reabre una orden cerrada', () => {
    expect(statusChanges(at('delivered'), 'reception')).toEqual([])
    expect(statusChanges(at('delivered'), 'admin')).toEqual([{ to: 'finished', kind: 'reopen', reasonRequired: true }])
    expect(statusChanges(at('cancelled', 'quote' as never), 'admin')).toEqual([
      { to: 'quote', kind: 'reopen', reasonRequired: true },
    ])
  })

  it('una cancelada sin estado anterior se reabre en recepción', () => {
    expect(reopenTarget(at('cancelled'))).toBe('reception')
  })
})

describe('changeOrderStatusSchema', () => {
  it('pide motivo para cancelar', () => {
    const r = changeOrderStatusSchema.safeParse({ from: 'quote', to: 'cancelled', reason: '  ' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]).toMatchObject({ path: ['reason'], message: 'Escribe el motivo' })
  })

  it('pide motivo para reabrir', () => {
    expect(changeOrderStatusSchema.safeParse({ from: 'delivered', to: 'finished', reason: null }).success).toBe(false)
  })

  it('avanzar no pide motivo y la nota vacía queda en null', () => {
    expect(changeOrderStatusSchema.parse({ from: 'reception', to: 'diagnosis', reason: '' })).toEqual({
      from: 'reception',
      to: 'diagnosis',
      reason: null,
    })
  })
})

describe('diffFields', () => {
  it('devuelve solo los campos que cambiaron, comparando arreglos por valor', () => {
    const before = { mileage: 100, belongings: ['jack'], reason: 'Ruido', other: 1 }
    const after = { mileage: 120, belongings: ['jack'], reason: 'Ruido', other: 2 }
    expect(diffFields(before, after, ['mileage', 'belongings', 'reason'])).toEqual({ mileage: { from: 100, to: 120 } })
  })
})

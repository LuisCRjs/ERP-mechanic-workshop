import { describe, expect, it } from 'vitest'
import { diffFields } from './order-history.ts'
import { changeOrderStatusSchema, reopenTarget, statusBlocker, statusChanges, stockEffect } from './order-status.ts'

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

describe('stockEffect', () => {
  it('salen al llegar a terminada o entregada, avanzando o al reabrir una cancelada', () => {
    expect(stockEffect('in_progress', 'finished')).toBe('issue')
    expect(stockEffect('approved', 'delivered')).toBe('issue')
    expect(stockEffect('cancelled', 'finished')).toBe('issue')
  })
  it('se reponen al regresar a en proceso; se pregunta al cancelar una terminada', () => {
    expect(stockEffect('finished', 'in_progress')).toBe('return')
    expect(stockEffect('finished', 'cancelled')).toBe('ask')
  })
  it('sin cambio en el almacén', () => {
    expect(stockEffect('finished', 'delivered')).toBeNull()
    expect(stockEffect('delivered', 'finished')).toBeNull()
    expect(stockEffect('in_progress', 'cancelled')).toBeNull()
    expect(stockEffect('cancelled', 'quote')).toBeNull()
  })
})

describe('changeOrderStatusSchema', () => {
  it('al cancelar una terminada exige indicar qué piezas regresan (puede ser ninguna)', () => {
    const base = { from: 'finished', to: 'cancelled', reason: 'No pagó' }
    expect(changeOrderStatusSchema.safeParse(base).success).toBe(false)
    expect(changeOrderStatusSchema.safeParse({ ...base, returnItemIds: [] }).success).toBe(true)
  })
})

describe('statusBlocker', () => {
  const ready = { diagnosis: 'Balatas gastadas', pendingDrafts: [], missingParts: [], timerStale: false, balance: '0.00', invoice: null }
  const code = (from: string, to: string, role: string, facts: object = {}) =>
    statusBlocker({ from, to } as Parameters<typeof statusBlocker>[0], role as Parameters<typeof statusBlocker>[1], { ...ready, ...facts })?.code ?? null

  it('sin nada pendiente, nada lo impide', () => {
    expect(code('in_progress', 'finished', 'mechanic')).toBeNull()
    expect(code('finished', 'delivered', 'cashier')).toBeNull()
  })

  it('al mecánico le pide diagnóstico, tiempo cerrado y todas las piezas; al mostrador no', () => {
    expect(code('diagnosis', 'quote', 'mechanic', { diagnosis: null })).toBe('diagnosis')
    expect(code('diagnosis', 'quote', 'reception', { diagnosis: null })).toBeNull()
    expect(code('in_progress', 'finished', 'mechanic', { timerStale: true })).toBe('timer')
    expect(code('in_progress', 'finished', 'reception', { timerStale: true })).toBeNull()
    expect(code('in_progress', 'finished', 'mechanic', { missingParts: ['Disco'] })).toBe('parts')
    expect(code('in_progress', 'finished', 'reception', { missingParts: ['Disco'] })).toBeNull()
  })

  it('nadie termina con algo sin elegir, pero sí se puede regresar o cancelar', () => {
    const facts = { pendingDrafts: ['Bujías'] }
    expect(code('in_progress', 'finished', 'mechanic', facts)).toBe('drafts')
    expect(code('approved', 'delivered', 'admin', facts)).toBe('drafts')
    expect(code('approved', 'quote', 'reception', facts)).toBeNull()
    expect(code('approved', 'cancelled', 'reception', facts)).toBeNull()
    expect(code('finished', 'delivered', 'reception', facts)).toBeNull()
  })

  it('con saldo solo entrega el Administrador', () => {
    expect(code('finished', 'delivered', 'reception', { balance: '10.00' })).toBe('balance')
    expect(code('finished', 'delivered', 'admin', { balance: '10.00' })).toBeNull()
    expect(code('finished', 'delivered', 'reception', { balance: '-10.00' })).toBeNull()
  })
})

import { computeTotals, type OrderDetail, type OrderStatus, type Role } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StatusBar } from './status-bar'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))

const session = vi.hoisted(() => ({ role: 'reception' as Role }))
vi.mock('@/features/auth/session', () => ({
  useCurrentUser: () => ({ id: 'u1', name: 'Usuario', email: 'u@x.com', workshopId: 'w1', role: session.role }),
}))

afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
  session.role = 'reception'
})

const now = new Date()

function makeOrder(status: OrderStatus, extra: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: '00000000-0000-4000-8000-000000000999',
    number: 7,
    status,
    statusBeforeCancel: null,
    cancelReason: null,
    customerId: '00000000-0000-4000-8000-0000000000a1',
    customer: { id: '00000000-0000-4000-8000-0000000000a1', name: 'Ana', phone: '5511110000' },
    vehicleId: '00000000-0000-4000-8000-000000000123',
    vehicle: { id: '00000000-0000-4000-8000-000000000123', make: 'Nissan', model: 'Versa', year: 2019, plates: null, vin: null, unitNumber: null },
    mileage: 1000,
    fuelLevel: null,
    reason: null,
    belongings: [],
    otherBelongings: null,
    damageNotes: null,
    receivedBy: { id: '00000000-0000-4000-8000-0000000000c3', name: 'Recepción' }, diagnosis: null, mechanic: null, takenBy: null, quoteSentAt: null, statusChangedAt: new Date(), notes: [],
    total: '0.00',
    balance: '0.00',
    deliveredAt: null,
    createdAt: now,
    updatedAt: now,
    quote: { items: [], discount: { type: 'none' }, totals: computeTotals([], { type: 'none' }) },
    ...extra,
  }
}

const respond = (order: OrderDetail) => ({ data: JSON.parse(JSON.stringify(order)) })

const queryClient = new QueryClient()
const wrap = (order: OrderDetail) => (
  <QueryClientProvider client={queryClient}>
    <StatusBar order={order} />
  </QueryClientProvider>
)
const renderBar = (order: OrderDetail) => render(wrap(order))

describe('StatusBar', () => {
  it('avanza al siguiente paso después de confirmar', async () => {
    http.post.mockResolvedValue(respond(makeOrder('diagnosis')))
    renderBar(makeOrder('reception'))

    fireEvent.click(await screen.findByRole('button', { name: /Pasar a Diagnóstico/ }))
    expect(await screen.findByText('La orden pasará de Recepción a Diagnóstico.')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Nota (opcional)'), { target: { value: 'Llega la pieza mañana' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith('/orders/00000000-0000-4000-8000-000000000999/status', {
        from: 'reception',
        to: 'diagnosis',
        reason: 'Llega la pieza mañana',
      }),
    )
  })

  it('cancelar pide motivo antes de llamar a la API', async () => {
    http.post.mockResolvedValue(respond(makeOrder('cancelled')))
    renderBar(makeOrder('quote'))

    expect(screen.getByRole('button', { name: 'Regresar a Diagnóstico' })).toBeTruthy()
    // Recepción está dos pasos atrás: no se puede regresar ahí.
    expect(screen.queryByRole('button', { name: /Recepción/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar orden' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Sí, cancelar orden' }))
    expect(await screen.findByText('Escribe el motivo')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'No aceptó la cotización' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar orden' }))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(expect.any(String), {
        from: 'quote',
        to: 'cancelled',
        reason: 'No aceptó la cotización',
      }),
    )
  })

  it('una orden entregada solo la reabre el administrador', async () => {
    const { unmount } = renderBar(makeOrder('delivered'))
    expect(screen.queryByRole('button')).toBeNull()
    unmount()

    session.role = 'admin'
    renderBar(makeOrder('delivered'))
    expect(screen.getByRole('button', { name: 'Reabrir orden en Terminada' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir orden' }))
    expect(await screen.findByText('La orden dejará de estar entregada y volverá a Terminada.')).toBeTruthy()
    expect(screen.getByLabelText('Motivo')).toBeTruthy()
  })

  it('con algo que pidió el mecánico sin elegir, avisa y no deja terminar', async () => {
    const draft = {
      id: '00000000-0000-4000-8000-0000000000d1', kind: 'part', description: 'Bujías', quantity: '4.00',
      author: { id: '00000000-0000-4000-8000-0000000000c3', name: 'Mecánico' }, packageName: null, dismissReason: null, createdAt: now,
    }
    http.get.mockImplementation(async (url: string) => ({ data: url.endsWith('/drafts') ? [draft] : [] }))
    renderBar(makeOrder('in_progress'))
    fireEvent.click(screen.getByRole('button', { name: /Pasar a Terminada/ }))
    expect(await screen.findByText('Antes de terminar, falta elegir o quitar: Bujías')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('con saldo pendiente, recepción no puede entregar', async () => {
    renderBar(makeOrder('finished', { total: '1160.00', balance: '960.00' }))
    fireEvent.click(screen.getByRole('button', { name: /Pasar a Entregada/ }))
    expect(await screen.findByText('Saldo pendiente de $960.00')).toBeTruthy()
    expect(screen.getByText(/Solo el Administrador puede entregarla a crédito/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Entregar a crédito' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('el administrador entrega a crédito con motivo', async () => {
    session.role = 'admin'
    http.post.mockResolvedValue(respond(makeOrder('delivered')))
    renderBar(makeOrder('finished', { total: '1160.00', balance: '960.00' }))
    fireEvent.click(screen.getByRole('button', { name: /Pasar a Entregada/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Entregar a crédito' }))
    expect(await screen.findByText('Escribe el motivo para entregar con saldo pendiente')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Paga el viernes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entregar a crédito' }))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(expect.any(String), { from: 'finished', to: 'delivered', reason: 'Paga el viernes' }),
    )
  })

  it('el carrito avanza hacia adelante y se echa de reversa al regresar', () => {
    const { rerender } = renderBar(makeOrder('reception'))
    const car = screen.getByTestId('order-car')
    expect(car.dataset.moving).toBeUndefined()

    rerender(wrap(makeOrder('quote')))
    expect(car.dataset.moving).toBe('forward')
    expect(parseFloat(car.style.left)).toBeCloseTo((2.5 / 7) * 100, 2)

    rerender(wrap(makeOrder('diagnosis')))
    expect(car.dataset.moving).toBe('back')
    expect(parseFloat(car.style.left)).toBeCloseTo((1.5 / 7) * 100, 2)
  })
})

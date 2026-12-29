import type { Order, Role } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { ordersKeys } from './api'
import { waitingText } from './format'
import { usePendingNotice } from './use-pending-notice'

const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
const info = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { info } }))
afterEach(() => {
  cleanup()
  http.get.mockReset()
  info.mockReset()
})

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const order = (n: number, extra: Partial<Order> = {}): Order => ({
  id: uuid(n), number: n, status: 'quote', statusBeforeCancel: null, cancelReason: null,
  customerId: uuid(100), customer: { id: uuid(100), name: 'Ana', phone: '5511110000' },
  vehicleId: uuid(101),
  vehicle: { id: uuid(101), make: 'Nissan', model: 'Versa', year: 2019, plates: null, vin: null, unitNumber: null },
  mileage: 1, fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null,
  diagnosis: 'Balatas', mechanic: { id: uuid(102), name: 'Juan' }, takenBy: null, quoteSentAt: null,
  statusChangedAt: new Date(), receivedBy: { id: uuid(103), name: 'Rosa' }, total: '0.00', balance: '0.00',
  deliveredAt: null, invoice: null, wantsInvoice: null, saleGroup: null, createdAt: new Date(), updatedAt: new Date(), ...extra,
})

function Probe({ role }: { role: Role }) {
  return <p>cuenta {usePendingNotice(role)}</p>
}

describe('usePendingNotice', () => {
  it('no avisa de lo que ya estaba; sí de lo que llega después, una vez', async () => {
    const qc = new QueryClient()
    http.get.mockResolvedValue({ data: [order(1), order(2, { quoteSentAt: new Date() })] })
    renderWithRouter(<QueryClientProvider client={qc}><Probe role="reception" /></QueryClientProvider>)
    expect(await screen.findByText('cuenta 1')).toBeTruthy()
    expect(info).not.toHaveBeenCalled()
    http.get.mockResolvedValue({ data: [order(1), order(3)] })
    await act(() => qc.invalidateQueries({ queryKey: ordersKeys.pending }))
    expect(await screen.findByText('cuenta 2')).toBeTruthy()
    await act(() => qc.invalidateQueries({ queryKey: ordersKeys.pending }))
    expect(info).toHaveBeenCalledTimes(1)
    expect(info.mock.calls[0]![0]).toBe('OS-000003 lista para cotizar')
  })

  it('el mecánico no consulta la bandeja', async () => {
    renderWithRouter(<QueryClientProvider client={new QueryClient()}><Probe role="mechanic" /></QueryClientProvider>)
    expect(await screen.findByText('cuenta 0')).toBeTruthy()
    expect(http.get).not.toHaveBeenCalled()
  })
})

it('waitingText', () => {
  const now = new Date('2026-12-26T12:00:00Z')
  const ago = (min: number) => waitingText(new Date(now.getTime() - min * 60_000), now)
  expect([ago(0), ago(12), ago(185), ago(1500), ago(3000)]).toEqual(['menos de 1 min', '12 min', '3 h', '1 día', '2 días'])
})

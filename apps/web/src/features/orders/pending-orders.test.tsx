import { computeTotals, type OrderDetail, type OrderStatus, type Role } from '@erp/shared'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { PendingOrders } from './pending-orders'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const session = vi.hoisted(() => ({ role: 'reception' as Role }))
vi.mock('@/features/auth/session', () => ({
  useCurrentUser: () => ({ id: '00000000-0000-4000-8000-000000000001', name: 'Sofía', email: 's@x.com', workshopId: 'w1', role: session.role }),
}))

afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
})

const now = new Date()
function makeOrder(status: OrderStatus, extra: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: uid(9), number: 6, status, statusBeforeCancel: null, cancelReason: null,
    customerId: uid(2), customer: { id: uid(2), name: 'Ana', phone: '9612345678' },
    vehicleId: uid(3), vehicle: { id: uid(3), make: 'Toyota', model: 'Hilux', year: 2018, plates: 'DTB4522', vin: null, unitNumber: null },
    mileage: 1000, fuelLevel: null, reason: 'Ruido', belongings: [], otherBelongings: null, damageNotes: null,
    receivedBy: { id: uid(1), name: 'Sofía' }, diagnosis: null, mechanic: { id: uid(4), name: 'Raúl' }, takenBy: null, quoteSentAt: null,
    statusChangedAt: now, notes: [], total: '1000.00', balance: '1000.00', deliveredAt: null, invoice: null, wantsInvoice: null, saleGroup: null, createdAt: now, updatedAt: now,
    quote: { items: [], discount: { type: 'none' }, totals: computeTotals([], { type: 'none' }) },
    ...extra,
  }
}

/** Una API mínima: la lista y el detalle salen de la misma orden, que cambia al cobrar. */
function setup(listed: OrderDetail, actual = listed) {
  const server = { order: actual }
  const json = (v: unknown) => ({ data: JSON.parse(JSON.stringify(v)) })
  http.get.mockImplementation(async (url: string) => {
    if (url === '/orders/pending') return json([listed])
    if (url === `/orders/${uid(9)}`) return json(server.order)
    return json([])
  })
  renderWithRouter(<PendingOrders />)
  return server
}
const pay = (server: { order: OrderDetail }, balance: string) =>
  http.post.mockImplementation(async () => {
    server.order = { ...server.order, balance }
    return { data: { summary: { total: '1000.00', billed: '1000.00', paid: '0.00', refunded: '0.00', balance }, payments: [], wantsInvoice: false, suggestedInvoice: null, noteNumber: null } }
  })

describe('PendingOrders', () => {
  it('el folio abre la orden y ningún botón queda dentro del enlace', async () => {
    setup(makeOrder('finished'))
    const link = await screen.findByRole('link', { name: 'OS-000006' })
    expect(link.getAttribute('href')).toBe(`/orders/${uid(9)}`)
    expect(document.querySelectorAll('a a, a button, a select, button a').length).toBe(0)
    expect(within(screen.getByRole('region', { name: 'Listas para entregar' })).getByText('Debe')).toBeTruthy()
  })

  it('cobrar y entregar: pagada completa, sigue la entrega', async () => {
    const server = setup(makeOrder('finished'))
    pay(server, '0.00')
    fireEvent.click(await screen.findByRole('button', { name: 'Cobrar y entregar OS-000006' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
    expect(await screen.findByText('La orden pasará de Terminada a Entregada.')).toBeTruthy()
  })

  it('cobrar y entregar: con pago parcial no se entrega', async () => {
    const server = setup(makeOrder('finished'))
    pay(server, '600.00')
    fireEvent.click(await screen.findByRole('button', { name: 'Cobrar y entregar OS-000006' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('La orden pasará de Terminada a Entregada.')).toBeNull()
  })

  it('ya pagada solo ofrece entregar', async () => {
    setup(makeOrder('finished', { balance: '0.00' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Entregar OS-000006' }))
    expect(await screen.findByText('La orden pasará de Terminada a Entregada.')).toBeTruthy()
  })

  it('ya la autorizó pide confirmar', async () => {
    setup(makeOrder('quote', { quoteSentAt: now }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ya la autorizó, OS-000006' }))
    expect(await screen.findByText('La orden pasará de Cotización a Aprobada.')).toBeTruthy()
  })

  it('si la orden ya cambió, no abre nada', async () => {
    setup(makeOrder('quote', { quoteSentAt: now }), makeOrder('approved'))
    fireEvent.click(await screen.findByRole('button', { name: 'Ya la autorizó, OS-000006' }))
    await waitFor(() => expect(http.get.mock.calls.filter(([url]) => url === '/orders/pending').length).toBe(2))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

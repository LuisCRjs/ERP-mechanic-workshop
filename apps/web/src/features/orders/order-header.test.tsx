import { computeTotals, type OrderDetail, type OrderStatus, type Role } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderHeader } from './order-header'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
vi.mock('@tanstack/react-router', () => ({ Link: ({ to: _to, params: _params, ...props }: { to: string; params?: unknown; children: ReactNode }) => <a href="/" {...props} /> }))
const session = vi.hoisted(() => ({ role: 'reception' as Role }))
vi.mock('@/features/auth/session', () => ({
  useCurrentUser: () => ({ id: 'u1', name: 'Usuario', email: 'u@x.com', workshopId: 'w1', role: session.role }),
}))

const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const ID = uid(9)
const now = new Date()

beforeEach(() => {
  http.get.mockResolvedValue({ data: [] })
})
afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
  session.role = 'reception'
})

function makeOrder(status: OrderStatus, extra: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: ID, number: 7, status, statusBeforeCancel: null, cancelReason: null,
    customerId: uid(1), customer: { id: uid(1), name: 'Ana', phone: '5511110000' },
    vehicleId: uid(2),
    vehicle: { id: uid(2), make: 'Nissan', model: 'Versa', year: 2019, plates: 'ABC123', vin: null, unitNumber: null },
    mileage: 85300, fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null,
    receivedBy: { id: uid(3), name: 'Recepción' }, diagnosis: null, mechanic: null, takenBy: null, quoteSentAt: null,
    statusChangedAt: now, notes: [], total: '1160.00', balance: '1160.00', deliveredAt: null, invoice: null, wantsInvoice: null, saleGroup: null, createdAt: now, updatedAt: now,
    quote: { items: [], discount: { type: 'none' }, totals: computeTotals([], { type: 'none' }) },
    ...extra,
  }
}

function setup(order: OrderDetail) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const ui = (o: OrderDetail) => (
    <QueryClientProvider client={qc}>
      <OrderHeader order={o} />
    </QueryClientProvider>
  )
  const view = render(ui(order))
  return { ...view, update: (o: OrderDetail) => view.rerender(ui(o)) }
}
const step = () => within(screen.getByRole('region', { name: 'Siguiente paso' }))
const openMenu = () => fireEvent.keyDown(screen.getByRole('button', { name: 'Más acciones' }), { key: 'Enter' })

describe('OrderHeader', () => {
  it('el folio es el título y el vehículo va aparte con sus datos', () => {
    setup(makeOrder('in_progress'))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('OS-000007')
    const vehicle = within(screen.getByRole('region', { name: 'Vehículo' }))
    expect(vehicle.getByText(/Nissan Versa/)).toBeTruthy()
    expect(vehicle.getByText('ABC123')).toBeTruthy()
    expect(vehicle.queryByText('VIN')).toBeNull()
  })

  it('antes de autorizarse es una cotización, no una deuda', () => {
    const { unmount } = setup(makeOrder('quote'))
    expect(screen.getByRole('region', { name: 'Cotizado, sin autorizar' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Cobrar' })).toBeNull()
    unmount()
    setup(makeOrder('approved', { balance: '960.00' }))
    const debt = within(screen.getByRole('region', { name: 'Debe' }))
    expect(debt.getByText('$960.00')).toBeTruthy()
    expect(debt.getByText('Total $1,160.00, cobrado $200.00')).toBeTruthy()
    expect(debt.getByRole('button', { name: 'Cobrar' })).toBeTruthy()
  })

  it('sin partidas no se marca como enviada', () => {
    setup(makeOrder('quote'))
    expect((step().getByRole('button', { name: 'Ya la envié al cliente' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('cancelar está en el menú y pide motivo', async () => {
    http.post.mockResolvedValue({ data: JSON.parse(JSON.stringify(makeOrder('cancelled'))) })
    setup(makeOrder('quote'))
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Cancelar orden' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sí, cancelar orden' }))
    expect(await screen.findByText('Escribe el motivo')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'No aceptó' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar orden' }))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(`/orders/${ID}/status`, { from: 'quote', to: 'cancelled', reason: 'No aceptó' }),
    )
  })

  it('reabrir solo le aparece al administrador', async () => {
    const { unmount } = setup(makeOrder('delivered', { balance: '0.00' }))
    openMenu()
    await screen.findByRole('menu')
    expect(screen.queryByRole('menuitem', { name: 'Reabrir orden' })).toBeNull()
    unmount()
    session.role = 'admin'
    setup(makeOrder('delivered', { balance: '0.00' }))
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Reabrir orden' }))
    expect(await screen.findByText('La orden dejará de estar entregada y volverá a Terminada.')).toBeTruthy()
  })

  it('entregar a crédito solo se le ofrece al administrador', () => {
    const { unmount } = setup(makeOrder('finished'))
    expect(step().queryByRole('button', { name: 'Entregar a crédito' })).toBeNull()
    unmount()
    session.role = 'admin'
    setup(makeOrder('finished'))
    expect(step().getByRole('button', { name: 'Entregar a crédito' })).toBeTruthy()
  })

  const paidSummary = (paid: string, balance: string) => ({
    data: { summary: { total: '1160.00', billed: '1160.00', paid, refunded: '0.00', balance }, payments: [], wantsInvoice: false, suggestedInvoice: null, noteNumber: null },
  })

  it('cobrar y entregar: ya pagada, pide confirmar la entrega', async () => {
    http.post.mockResolvedValue(paidSummary('1160.00', '0.00'))
    const { update } = setup(makeOrder('finished'))
    fireEvent.click(step().getByRole('button', { name: 'Cobrar y entregar' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    update(makeOrder('finished', { balance: '0.00' }))
    expect(await screen.findByText('La orden pasará de Terminada a Entregada.')).toBeTruthy()
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('si pidió factura, se hace entre el cobro y la entrega; dejarla para después no detiene la entrega', async () => {
    http.get.mockImplementation(async (url: string) => ({ data: url.startsWith('/invoices/orders/') ? { ready: true, invoices: [], complements: [] } : [] }))
    http.post.mockResolvedValue(paidSummary('1160.00', '0.00'))
    const { update } = setup(makeOrder('finished'))
    fireEvent.click(step().getByRole('button', { name: 'Cobrar y entregar' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Sí' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1))
    update(makeOrder('finished', { balance: '0.00', wantsInvoice: true, saleGroup: 'to_invoice' }))
    expect(await screen.findByRole('heading', { name: 'Facturar OS-000007' })).toBeTruthy()
    expect(screen.queryByText('La orden pasará de Terminada a Entregada.')).toBeNull()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(await screen.findByText('La orden pasará de Terminada a Entregada.')).toBeTruthy()
  })

  it('cobrar y entregar: si queda debiendo, no sigue con la entrega', async () => {
    http.post.mockResolvedValue(paidSummary('160.00', '1000.00'))
    const { update } = setup(makeOrder('finished'))
    fireEvent.click(step().getByRole('button', { name: 'Cobrar y entregar' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    update(makeOrder('finished', { balance: '1000.00' }))
    // Pagada después por otro lado: tampoco se abre sola.
    update(makeOrder('finished', { balance: '0.00' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

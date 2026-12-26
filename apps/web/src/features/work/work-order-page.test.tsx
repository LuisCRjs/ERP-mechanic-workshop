import type { OrderStatus, WorkOrderDetail } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { WorkOrderPage } from './work-order-page'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))
afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
})

const ID = '00000000-0000-4000-8000-000000000999'
const makeOrder = (status: OrderStatus, extra: Partial<WorkOrderDetail> = {}): WorkOrderDetail => ({
  id: ID,
  number: 7,
  status,
  customerName: 'Cliente',
  vehicle: { make: 'Nissan', model: 'Versa', year: 2019, plates: 'ABC123', vin: null, unitNumber: null, color: null, engine: null },
  mileage: 1000,
  reason: 'Ruido al frenar',
  belongings: [],
  otherBelongings: null,
  damageNotes: null,
  diagnosis: null,
  createdAt: new Date(),
  items: [],
  notes: [],
  missingParts: null,
  ...extra,
})
const renderPage = (order: WorkOrderDetail) =>
  renderWithRouter(
    <QueryClientProvider client={new QueryClient()}>
      <WorkOrderPage order={order} />
    </QueryClientProvider>,
  )
const button = async (name: string) => (await screen.findByRole('button', { name })) as HTMLButtonElement

describe('WorkOrderPage', () => {
  it('pide guardar el diagnóstico antes de mandarla a cotizar', async () => {
    renderPage(makeOrder('diagnosis'))
    expect((await button('Mandar a cotizar')).disabled).toBe(true)
    http.put.mockResolvedValue({ data: makeOrder('diagnosis', { diagnosis: 'Balatas gastadas' }) })
    fireEvent.change(screen.getByLabelText('Diagnóstico o revisión'), { target: { value: 'Balatas gastadas' } })
    expect(await screen.findByText('Guarda el diagnóstico antes de continuar.')).toBeTruthy()
    fireEvent.click(await button('Guardar diagnóstico'))
    await waitFor(() => expect(http.put).toHaveBeenCalledWith(`/work/${ID}/diagnosis`, { diagnosis: 'Balatas gastadas' }))
  })

  it('termina el trabajo después de confirmar', async () => {
    http.post.mockResolvedValue({ data: makeOrder('finished') })
    renderPage(makeOrder('in_progress'))
    fireEvent.click(await button('Terminar trabajo'))
    expect(await screen.findByText(/refacciones saldrán del almacén/)).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
    fireEvent.click(await button('Confirmar'))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(`/work/${ID}/status`, { from: 'in_progress', to: 'finished', reason: null }),
    )
  })

  it('no deja terminar si falta una pieza y permite reportar la que no le queda', async () => {
    const item = { kind: 'part' as const, laborMode: null, quantity: '1' }
    const id = '00000000-0000-4000-8000-000000000001'
    renderPage(
      makeOrder('in_progress', {
        missingParts: 1,
        items: [
          { ...item, id, description: 'Balatas', part: { situation: 'arrived', promisedOn: null } },
          { ...item, id: ID, description: 'Disco', part: { situation: 'ordered', promisedOn: '2026-12-29' } },
        ],
      }),
    )
    expect((await button('Terminar trabajo')).disabled).toBe(true)
    expect(screen.getByText('Para terminar falta que llegue: Disco.')).toBeTruthy()
    expect(screen.getByText('Pedida, llega el mar 29 dic')).toBeTruthy()
    http.post.mockResolvedValue({ data: makeOrder('in_progress') })
    fireEvent.click(await button('No le queda'))
    fireEvent.change(await screen.findByLabelText('Por qué no le queda'), { target: { value: 'Rosca distinta' } })
    fireEvent.click(await button('Reportar'))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/work/${ID}/items/${id}/reject`, { note: 'Rosca distinta' }))
  })

  it('en cotización no hay siguiente paso', async () => {
    renderPage(makeOrder('quote', { diagnosis: 'Listo' }))
    expect(await screen.findByText(/Esperando la cotización/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Mandar a cotizar' })).toBeNull()
  })
})

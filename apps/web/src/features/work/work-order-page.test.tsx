import type { OrderStatus, WorkOrderDetail } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { WorkOrderPage } from './work-order-page'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))
vi.mock('@/features/auth/session', () => ({ useCurrentUser: () => ({ id: 'yo', role: 'mechanic' }) }))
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
  timer: { runningSince: null, workedSeconds: 0, stale: false, stop: null },
  inspection: [],
  drafts: [],
  pendingDrafts: 0,
  photos: [],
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
    const item = { kind: 'part' as const, laborMode: null, quantity: '1', done: false }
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

  it('marca trabajos, pausa con motivo y avisa lo que falta marcar al terminar', async () => {
    const labor = { id: ID, kind: 'labor' as const, laborMode: 'fixed' as const, description: 'Cambio de balatas', quantity: '1', part: null, done: false }
    const order = makeOrder('in_progress', {
      items: [labor],
      timer: { runningSince: new Date(Date.now() - 80 * 60_000), workedSeconds: 0, stale: false, stop: null },
    })
    http.put.mockResolvedValue({ data: order })
    http.post.mockResolvedValue({ data: order })
    renderPage(order)
    expect(await screen.findByText('Trabajando, lleva 1 h 20 min')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Cambio de balatas'))
    await waitFor(() => expect(http.put).toHaveBeenCalledWith(`/work/${ID}/items/${ID}/done`, { done: true }))
    fireEvent.click(await button('Terminar trabajo'))
    expect(await screen.findByText('No has marcado como hecho:')).toBeTruthy()
    fireEvent.click(await button('Volver'))

    fireEvent.click(await button('Pausar'))
    const send = async () => fireEvent.click((await screen.findAllByRole('button', { name: 'Pausar' })).at(-1)!)
    await screen.findByText('Pausar el trabajo')
    await send()
    expect(await screen.findByText('Elige un motivo')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Espera una pieza'))
    await send()
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/work/${ID}/pause`, { reason: 'waiting_part', note: null, stoppedAt: null }))
  })

  it('pide piezas en genérico: toca lo común, escribe lo demás y pone cantidades', async () => {
    http.post.mockResolvedValue({ data: makeOrder('diagnosis') })
    renderPage(makeOrder('diagnosis'))
    fireEvent.click(await button('Pedir piezas o mano de obra'))
    fireEvent.click(await button('Filtro de aceite'))
    fireEvent.click(await button('Bujías'))
    fireEvent.click(await button('Filtro de aire'))
    fireEvent.click(await button('Filtro de aire'))
    fireEvent.change(screen.getByLabelText('Cantidad de Bujías'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Otra cosa'), { target: { value: 'Soporte de motor' } })
    // Lo escrito y sin agregar no se pierde en silencio.
    fireEvent.click(await button('Pedir (2)'))
    expect(await screen.findByText(/Toca \+ para agregar/)).toBeTruthy()
    fireEvent.click(await button('Agregar a la lista'))
    fireEvent.click(await button('Pedir (3)'))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(`/work/${ID}/drafts`, {
        items: [
          { kind: 'part', description: 'Filtro de aceite', quantity: '1.00' },
          { kind: 'part', description: 'Bujías', quantity: '4.00' },
          { kind: 'part', description: 'Soporte de motor', quantity: '1.00' },
        ],
      }),
    )
  })

  it('guarda la revisión con cada toque', async () => {
    http.put.mockResolvedValue({ data: makeOrder('diagnosis') })
    renderPage(makeOrder('diagnosis'))
    fireEvent.click(await screen.findByText(/Lista de revisión/))
    fireEvent.click(within(screen.getByRole('group', { name: 'Batería' })).getByRole('button', { name: 'Urgente' }))
    await waitFor(() => expect(http.put).toHaveBeenCalledWith(`/work/${ID}/inspection/battery`, { result: 'urgent', note: '' }))
  })

  it('en cotización no hay siguiente paso', async () => {
    renderPage(makeOrder('quote', { diagnosis: 'Listo' }))
    expect(await screen.findByText(/Esperando la cotización/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Mandar a cotizar' })).toBeNull()
  })
})

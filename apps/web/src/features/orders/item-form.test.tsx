import type { ItemDraft } from '@erp/shared'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { ItemForm } from './item-form'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
afterEach(cleanup)

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const service = {
  id: id(1), code: 'S-0001', name: 'Cambio de balatas', category: null, laborMode: 'fixed', price: '450.00', hours: null,
  satProductKey: null, satUnitKey: null, active: true, notes: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
}

it('al elegir un servicio se respeta la cantidad que pidió el mecánico', async () => {
  http.get.mockImplementation(async (url: string) =>
    url === '/services' ? { data: { items: [service], total: 1, page: 1, perPage: 20 } } : { data: [] },
  )
  const draft = { id: id(2), kind: 'labor', description: 'Balatas', quantity: '2' } as unknown as ItemDraft
  await renderWithRouter(<ItemForm orderId={id(3)} customerId={id(4)} vehicleId={id(5)} draft={draft} onDone={() => {}} />)
  fireEvent.change(await screen.findByLabelText('Servicio del catálogo (opcional)'), { target: { value: 'balatas' } })
  fireEvent.click(await screen.findByRole('button', { name: /Cambio de balatas/ }))
  await waitFor(() => expect((screen.getByLabelText('Descripción') as HTMLInputElement).value).toBe('Cambio de balatas'))
  expect((screen.getByLabelText('Cantidad') as HTMLInputElement).value).toBe('2')
  expect((screen.getByLabelText('Precio unitario (sin IVA)') as HTMLInputElement).value).toBe('450.00')
})

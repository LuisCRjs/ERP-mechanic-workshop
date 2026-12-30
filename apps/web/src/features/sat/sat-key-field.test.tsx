import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { SatKeyField } from './sat-key-field'

const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
afterEach(() => {
  cleanup()
  http.get.mockReset()
})

const BRAKES = [
  { key: '25171713', name: 'Almohadillas de discos de freno' },
  { key: '25171712', name: 'Zapatas de freno de tambor' },
  { key: '25171708', name: 'Freno de disco' },
  { key: '25171725', name: 'Freno de banda' },
]

function Setup({ name = '', initial = '', category }: { name?: string; initial?: string; category?: string }) {
  const [value, setValue] = useState(initial)
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  return (
    <QueryClientProvider client={client}>
      <SatKeyField id="k" label="Clave del SAT" catalog="part" name={name} value={value} onChange={setValue} fallback={category ? { key: category, from: 'De la categoría' } : null} />
      <output>{value}</output>
    </QueryClientProvider>
  )
}
const chosen = () => screen.getByRole('status', { hidden: true }).textContent

it('propone tres por el nombre; al elegir una se ve con su nombre y se puede cambiar', async () => {
  http.get.mockResolvedValue({ data: BRAKES })
  render(<Setup name="Balatas" />)
  expect(await screen.findAllByRole('listitem')).toHaveLength(3)
  expect(chosen()).toBe('') // proponer no es elegir
  fireEvent.click(screen.getByRole('button', { name: /25171713/ }))
  expect(chosen()).toBe('25171713')
  expect(await screen.findByText(/Almohadillas de discos/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
  expect(await screen.findAllByRole('listitem')).toHaveLength(4)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'tambor' } })
  await waitFor(() => expect(http.get).toHaveBeenLastCalledWith('/sat/products', { params: { q: 'tambor', kind: 'part' } }))
  fireEvent.click(await screen.findByRole('button', { name: /25171712/ }))
  expect(chosen()).toBe('25171712')
})

it('sin nombre no busca; con categoría se ve la que hereda', async () => {
  http.get.mockResolvedValue({ data: BRAKES })
  const { unmount } = render(<Setup />)
  expect(screen.getByText(/Escribe el nombre/)).toBeTruthy()
  expect(http.get).not.toHaveBeenCalled()
  unmount()
  render(<Setup name="Balatas" category="25171708" />)
  expect(await screen.findByText(/Freno de disco/)).toBeTruthy()
  expect(screen.getByText(/De la categoría/)).toBeTruthy()
  expect(chosen()).toBe('')
})

it('avisa si la clave guardada no existe en el catálogo', async () => {
  http.get.mockResolvedValue({ data: [] })
  render(<Setup initial="99999999" />)
  expect(await screen.findByText('No está en el catálogo del SAT.')).toBeTruthy()
})

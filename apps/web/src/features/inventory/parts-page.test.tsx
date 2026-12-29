import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Role } from '@erp/shared'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PartsPage } from './parts-page'
import { stockWarning } from './stock-text'

const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, params: _p, ...props }: { to: string; params?: unknown; children: ReactNode }) => <a href={to} {...props} />,
}))
const session = vi.hoisted(() => ({ role: 'admin' as Role }))
vi.mock('@/features/auth/session', () => ({ useCurrentUser: () => ({ id: 'u1', role: session.role }) }))

const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const part = (n: number, name: string, stock: string) => ({
  id: uid(n), code: `P-00000${n}`, name, brand: { id: uid(9), name: 'Brembo' }, partNumber: `X-${n}`, origin: null, unit: 'set', shelfLocation: 'A-1',
  active: true, stock, minStock: '2.000', lastCost: null, price: '100.00', category: null,
})
function setup(items: unknown[], filters = {}, onSearch = vi.fn()) {
  http.get.mockImplementation(async (url: string) => ({ data: url === '/inventory/parts' ? { items, total: items.length, page: 1, perPage: 20 } : [] }))
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PartsPage filters={filters} onSearch={onSearch} />
    </QueryClientProvider>,
  )
  return onSearch
}

afterEach(() => {
  cleanup()
  http.get.mockReset()
  session.role = 'admin'
})

describe('stockWarning', () => {
  it('en cero está agotada aunque no tenga mínimo', () => {
    expect(stockWarning({ stock: '0.000', minStock: null })?.text).toBe('Agotada')
    expect(stockWarning({ stock: '1.000', minStock: '2.000' })?.text).toBe('Queda poco')
    expect(stockWarning({ stock: '-1.000', minStock: null })?.text).toBe('Menos de cero')
    expect(stockWarning({ stock: '2.000', minStock: '2.000' })).toBeNull()
  })
})

describe('PartsPage', () => {
  it('dice cuántas hay con su unidad y deja elegir dos como equivalentes', async () => {
    setup([part(1, 'Balatas delanteras', '10.000'), part(2, 'Balatas traseras', '1.000')])
    expect(await screen.findByText('10 juegos')).toBeTruthy()
    expect(screen.getByText('1 juego')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Balatas delanteras P-000001' }))
    const link = screen.getByRole('button', { name: 'Son equivalentes' }) as HTMLButtonElement
    expect(link.disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Balatas traseras P-000002' }))
    expect(link.disabled).toBe(false)
  })

  it('el mecánico ve cuántas hay, sin precio ni casillas', async () => {
    session.role = 'mechanic'
    setup([part(1, 'Balatas delanteras', '10.000')])
    expect(await screen.findByText('10 juegos')).toBeTruthy()
    expect(screen.queryByText('$100.00')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('sin resultados ofrece quitar los filtros', async () => {
    const onSearch = setup([], { q: 'filtro cabina' })
    expect(await screen.findByText('Nada coincide con “filtro cabina”')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
    await waitFor(() => expect(onSearch).toHaveBeenCalledWith({}))
  })
})

import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSidebar } from '@/components/app-shell/sidebar-store'
import { api } from '@/lib/api'
import { renderWithRouter } from '@/test/render-with-router'
import { isSearchable } from './api'
import { SearchDialog } from './search-dialog'

const ID = '11111111-1111-4111-8111-111111111111'
const NOW = '2026-12-28T12:00:00.000Z'
const list = (items: unknown[], total = items.length) => ({ data: { items, total, page: 1, perPage: 20 } })
const customer = (name: string) => ({
  id: ID, name, phone: '9611234567', email: null, rfc: null, address: null, notes: null, priceListId: null, legalName: null, taxRegime: null, postalCode: null, cfdiUse: null, createdAt: NOW, updatedAt: NOW,
})

/** Cada lista responde lo que diga `answers`; sin respuesta, vacía. */
let answers: Record<string, (q: string) => unknown>
const calls: string[] = []

beforeEach(() => {
  answers = {}
  calls.length = 0
  useSidebar.setState({ open: {}, mobileOpen: false, searchOpen: true })
  vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    const { q } = config?.params as { q: string }
    calls.push(`${url} ${q}`)
    return (await answers[url]?.(q)) ?? list([])
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function type(text: string) {
  fireEvent.change(await screen.findByRole('combobox'), { target: { value: text } })
}
const show = () => renderWithRouter(<SearchDialog role="reception" />)

describe('buscador general', () => {
  it('busca desde dos letras, o con un número (el folio)', () => {
    expect(['', 'a', '4', 'ab'].map(isSearchable)).toEqual([false, false, true, true])
  })

  it('pregunta en las cuatro listas y abre lo elegido con Enter', async () => {
    answers['/customers'] = () => list([customer('María Ocampo')])
    show()
    await type('ocampo')
    const option = await screen.findByRole('option', { name: /María Ocampo/ })
    expect(calls.sort()).toEqual(['/customers ocampo', '/inventory/parts ocampo', '/orders ocampo', '/vehicles ocampo'])
    expect(option.getAttribute('href')).toBe(`/customers/${ID}`)
    expect(option.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
    expect(useSidebar.getState().searchOpen).toBe(false)
  })

  it('una respuesta vieja que llega tarde no pisa a la nueva', async () => {
    let answerOld = (_: unknown) => {}
    answers['/customers'] = (q) =>
      q === 'viejo' ? new Promise((resolve) => (answerOld = resolve)) : list([customer('Cliente nuevo')])
    show()
    await type('viejo')
    await waitFor(() => expect(calls).toContain('/customers viejo'))
    await type('nuevo')
    await screen.findByRole('option', { name: /Cliente nuevo/ })
    await act(async () => answerOld(list([customer('Cliente viejo')])))
    expect(screen.queryByRole('option', { name: /Cliente viejo/ })).toBeNull()
    expect(screen.getByRole('option', { name: /Cliente nuevo/ })).toBeTruthy()
  })

  it('mientras llega lo nuevo, Enter no abre un resultado anterior', async () => {
    answers['/customers'] = (q) => (q === 'uno' ? list([customer('Cliente uno')]) : new Promise(() => {}))
    show()
    await type('uno')
    await screen.findByRole('option', { name: /Cliente uno/ })
    await type('dos')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
    expect(useSidebar.getState().searchOpen).toBe(true)
    expect(screen.getByText('Buscando…')).toBeTruthy()
  })

  it('dice cuando no hay nada', async () => {
    show()
    await type('zzz')
    expect(await screen.findByText('No encontramos “zzz”.')).toBeTruthy()
  })

  it('si una lista falla se ven las demás, y dice cuál faltó', async () => {
    answers['/customers'] = () => list([customer('María Ocampo')])
    answers['/orders'] = () => Promise.reject(new Error('sin red'))
    show()
    await type('ocampo')
    expect(await screen.findByRole('option', { name: /María Ocampo/ })).toBeTruthy()
    expect(screen.getByText('No se pudo buscar en órdenes.')).toBeTruthy()
  })

  it('si fallan todas, deja intentar de nuevo', async () => {
    for (const url of ['/orders', '/vehicles', '/customers', '/inventory/parts']) answers[url] = () => Promise.reject(new Error('sin red'))
    show()
    await type('ocampo')
    const retry = await screen.findByRole('button', { name: 'Intentar de nuevo' })
    answers = { '/customers': () => list([customer('María Ocampo')]) }
    fireEvent.click(retry)
    expect(await screen.findByRole('option', { name: /María Ocampo/ })).toBeTruthy()
  })

  it('con más de cinco ofrece verlos todos', async () => {
    answers['/customers'] = () => list(Array.from({ length: 6 }, (_, i) => ({ ...customer(`Cliente ${i}`), id: ID.replace(/1$/, String(i)) })), 12)
    show()
    await type('cliente')
    const all = await screen.findByRole('option', { name: 'Ver todos los clientes (12)' })
    expect(all.getAttribute('href')).toBe('/customers?q=cliente')
    expect(screen.queryByText('Cliente 5')).toBeNull()
  })

  it('al cerrar, el foco regresa a donde estaba', async () => {
    useSidebar.setState({ searchOpen: false })
    renderWithRouter(
      <>
        <button type="button">Abrir</button>
        <SearchDialog role="reception" />
      </>,
    )
    const opener = await screen.findByRole('button', { name: 'Abrir' })
    opener.focus()
    act(() => useSidebar.getState().setSearchOpen(true))
    const input = await screen.findByRole('combobox')
    await waitFor(() => expect(document.activeElement).toBe(input))
    fireEvent.keyDown(input, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it('Ctrl K lo abre', async () => {
    useSidebar.setState({ searchOpen: false })
    show()
    await waitFor(() => {
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
      expect(useSidebar.getState().searchOpen).toBe(true)
    })
  })
})

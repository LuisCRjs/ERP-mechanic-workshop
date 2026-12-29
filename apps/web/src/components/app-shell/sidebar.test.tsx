import type { Role } from '@erp/shared'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { canSearch, canVisit, sectionsFor, topItemsFor } from './navigation'
import { Sidebar } from './sidebar'
import { useSidebar } from './sidebar-store'

const user = (role: Role) => ({ id: 'u1', name: 'Luis', email: 'l@x.com', workshopId: 'w1', role })

beforeEach(() => {
  localStorage.clear()
  useSidebar.setState({ open: {}, mobileOpen: false, searchOpen: false })
  // jsdom no lo trae; el menú de celular lo usa para cerrarse si la pantalla crece.
  window.matchMedia = vi.fn(() => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList)
})
afterEach(cleanup)

const renderSidebar = (role: Role) => renderWithRouter(<Sidebar user={user(role)} onLogout={() => {}} />)

describe('sectionsFor', () => {
  it('el administrador ve todas las secciones', () => {
    expect(sectionsFor('admin').map((s) => s.label)).toEqual(['Caja', 'Inventario', 'Compras', 'Administración'])
    expect(topItemsFor('admin').map((i) => i.label)).toEqual(['Inicio', 'Órdenes', 'Clientes', 'Vehículos'])
  })

  it('el mecánico solo entra a sus órdenes y a refacciones', () => {
    for (const path of ['/work', '/work/1', '/parts', '/parts/1']) expect(canVisit('mechanic', path)).toBe(true)
    for (const path of ['/', '/lookup', '/customers', '/vehicles', '/services', '/orders/1', '/partsx']) {
      expect(canVisit('mechanic', path)).toBe(false)
      expect(canVisit('reception', path)).toBe(true)
    }
  })

  it('buscar es del mostrador, no del mecánico', () => {
    for (const role of ['admin', 'reception', 'cashier'] as const) expect(canSearch(role)).toBe(true)
    expect(canSearch('mechanic')).toBe(false)
  })

  it('recepción cobra y registra gastos, pero no ve Por pagar', () => {
    const labels = sectionsFor('reception').flatMap((s) => s.items.map((i) => i.label))
    expect(labels).toContain('Cobros')
    expect(labels).toContain('Proveedores')
    expect(labels).toContain('Gastos')
    expect(labels).not.toContain('Por pagar')
  })
})

describe('Sidebar', () => {
  it('Órdenes está a un toque, con el menú como viene', async () => {
    renderSidebar('reception')
    expect((await screen.findByRole('link', { name: 'Órdenes' })).getAttribute('href')).toBe('/orders')
    expect(screen.getByRole('link', { name: 'Cobros' }).getAttribute('href')).toBe('/collections')
  })

  it('Buscar abre el buscador; la consulta por vehículo está en Inventario', async () => {
    renderSidebar('admin')
    fireEvent.click(await screen.findByRole('button', { name: 'Buscar' }))
    expect(useSidebar.getState().searchOpen).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Inventario' }))
    expect(screen.getByRole('link', { name: 'Refacciones por vehículo' }).getAttribute('href')).toBe('/lookup')
  })

  it('el menú del mecánico son solo Mis órdenes y Refacciones, sin búsqueda', async () => {
    renderSidebar('mechanic')
    const nav = await screen.findByRole('navigation')
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Mis órdenes', 'Refacciones'])
    expect(within(nav).queryAllByRole('button')).toEqual([])
    expect(screen.queryByRole('button', { name: 'Buscar' })).toBeNull()
  })

  it('las secciones se despliegan y se recuerdan', async () => {
    renderSidebar('admin')
    const purchases = await screen.findByRole('button', { name: 'Compras' })
    expect(purchases.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Gastos' })).toBeNull()

    fireEvent.click(purchases)
    expect(purchases.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'Por pagar' }).getAttribute('href')).toBe('/payables')
    expect(useSidebar.getState().open).toEqual({ purchases: true })
    expect(localStorage.getItem('erp-sidebar')).toContain('"purchases":true')

    fireEvent.click(purchases)
    expect(screen.queryByRole('link', { name: 'Gastos' })).toBeNull()
  })

  it('Caja empieza abierta y se puede dejar cerrada', async () => {
    renderSidebar('cashier')
    const cash = await screen.findByRole('button', { name: 'Caja' })
    expect(cash.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(cash)
    expect(screen.queryByRole('link', { name: 'Cobros' })).toBeNull()
    expect(useSidebar.getState().open).toEqual({ cash: false })
  })

  it('en celular es un diálogo: el foco entra en la pantalla actual y Escape lo cierra', async () => {
    renderSidebar('admin')
    await screen.findByRole('navigation')
    act(() => useSidebar.getState().setMobileOpen(true))
    const dialog = await screen.findByRole('dialog', { name: 'Menú principal' })
    expect(document.activeElement?.textContent).toContain('Inicio')
    expect(dialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(useSidebar.getState().mobileOpen).toBe(false)
  })

  it('en celular también se cierra al tocar la pantalla en la que ya está', async () => {
    renderSidebar('admin')
    await screen.findByRole('navigation')
    act(() => useSidebar.getState().setMobileOpen(true))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('link', { name: 'Inicio' }))
    expect(useSidebar.getState().mobileOpen).toBe(false)
  })

  it('Inicio está activo en la página principal', async () => {
    renderSidebar('cashier')
    const nav = await screen.findByRole('navigation')
    expect(within(nav).getByRole('link', { name: 'Inicio' }).getAttribute('aria-current')).toBe('page')
  })
})

import type { Role } from '@erp/shared'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { sectionsFor } from './navigation'
import { Sidebar } from './sidebar'
import { useSidebar } from './sidebar-store'

const user = (role: Role) => ({ id: 'u1', name: 'Luis', email: 'l@x.com', workshopId: 'w1', role })

beforeEach(() => {
  localStorage.clear()
  useSidebar.setState({ open: {}, mobileOpen: false })
})
afterEach(cleanup)

const renderSidebar = (role: Role) => renderWithRouter(<Sidebar user={user(role)} onLogout={() => {}} />)

describe('sectionsFor', () => {
  it('el administrador ve todas las secciones', () => {
    expect(sectionsFor('admin').map((s) => s.label)).toEqual(['Servicio', 'Caja', 'Inventario', 'Compras', 'Administración'])
  })

  it('el mecánico no ve caja, compras ni administración, ni órdenes o entradas', () => {
    const sections = sectionsFor('mechanic')
    expect(sections.map((s) => s.label)).toEqual(['Servicio', 'Inventario'])
    expect(sections.flatMap((s) => s.items.map((i) => i.label))).toEqual(['Mis órdenes', 'Clientes', 'Vehículos', 'Refacciones', 'Servicios'])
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
  it('la búsqueda arriba lleva a la Consulta; Consulta ya no es una opción del menú', async () => {
    renderSidebar('admin')
    const search = await screen.findByRole('link', { name: /Consulta: buscar refacciones/ })
    expect(search.getAttribute('href')).toBe('/lookup')
    expect(screen.queryByRole('link', { name: 'Consulta' })).toBeNull()
  })

  it('las secciones se despliegan y se recuerdan', async () => {
    renderSidebar('admin')
    const caja = await screen.findByRole('button', { name: 'Caja' })
    expect(caja.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Cobros' })).toBeNull()

    fireEvent.click(caja)
    expect(caja.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'Por cobrar' }).getAttribute('href')).toBe('/receivables')
    expect(useSidebar.getState().open).toEqual({ cash: true })
    expect(localStorage.getItem('erp-sidebar')).toContain('"cash":true')

    fireEvent.click(caja)
    expect(screen.queryByRole('link', { name: 'Cobros' })).toBeNull()
  })

  it('Inicio está activo en la página principal', async () => {
    renderSidebar('cashier')
    const nav = await screen.findByRole('navigation')
    expect(within(nav).getByRole('link', { name: 'Inicio' }).getAttribute('aria-current')).toBe('page')
  })
})

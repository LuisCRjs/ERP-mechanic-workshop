import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { PartForm } from './part-form'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
})

const list = { id: '00000000-0000-4000-8000-0000000000d1', name: 'Público', defaultMarginPercent: '40.00', isDefault: true, position: 1, active: true }
const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('alta de refacción', () => {
  it('"Más datos" empieza cerrado, se puede llenar y todo se manda', async () => {
    http.get.mockImplementation(async (url: string, options?: { params?: { q?: string } }) => {
      if (url === '/inventory/price-lists') return { data: [list] }
      if (url === '/sat/products') return { data: [{ key: '25171713', name: 'Almohadillas de discos de freno' }] }
      if (url === '/sat/units') return { data: options?.params?.q === 'juego' ? [{ key: 'SET', name: 'Conjunto', symbol: null }] : [{ key: 'H87', name: 'Pieza', symbol: null }] }
      return { data: [] }
    })
    http.post.mockRejectedValue(new Error('no importa'))
    renderWithRouter(<PartForm onSaved={vi.fn()} onCancel={vi.fn()} />)
    const more = (await screen.findByText('Más datos')).closest('details')!
    expect(more.open).toBe(false)
    type('Nombre', 'Balata')
    type(/Costo sin IVA/, '100')
    expect(await screen.findByText(/140\.00/, { selector: 'summary span' })).toBeTruthy()

    // La clave del SAT sale del nombre y se acepta con un toque.
    fireEvent.click(await screen.findByRole('button', { name: /25171713 Almohadillas/ }))
    expect(http.get).toHaveBeenCalledWith('/sat/products', { params: { q: 'Balata', kind: 'part' } })

    fireEvent.click(screen.getByText('Más datos'))
    type(/Ubicación/, 'Anaquel 1')
    type(/Avisar si quedan menos de/, '2')
    type(/^Código \(/, 'cap-1')
    type(/Tipo de pieza/, 'oem')
    type(/Código de barras/, '750123')
    const unit = screen.getByRole('group', { name: 'Unidad del SAT', hidden: true })
    expect(await within(unit).findByText(/Pieza/)).toBeTruthy()
    fireEvent.click(within(unit).getByRole('button', { name: 'Cambiar', hidden: true }))
    fireEvent.change(within(unit).getByRole('searchbox', { hidden: true }), { target: { value: 'juego' } })
    fireEvent.click(await within(unit).findByRole('button', { name: /SET/, hidden: true }))
    type(/Notas/, 'Delantera')
    fireEvent.click(screen.getByRole('button', { name: 'Agregar número' }))
    type('Marca del número', 'Nissan')
    type('Número', '41060-1HL0A')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    await waitFor(() => expect(http.post).toHaveBeenCalled())
    expect(http.post.mock.calls[0]![1]).toMatchObject({
      name: 'Balata',
      shelfLocation: 'Anaquel 1',
      minStock: '2.000',
      code: 'CAP-1',
      origin: 'oem',
      barcode: '750123',
      satProductKey: '25171713',
      satUnitKey: 'SET',
      notes: 'Delantera',
      active: true,
      references: [{ kind: 'oe', brandName: 'Nissan', number: '41060-1HL0A' }],
    })
  })

  it('un error en "Más datos" lo abre y lleva el cursor ahí', async () => {
    http.get.mockResolvedValue({ data: [] })
    renderWithRouter(<PartForm defaultName="Balata" onSaved={vi.fn()} onCancel={vi.fn()} />)
    const min = await screen.findByLabelText(/Avisar si quedan menos de/)
    type(/Costo sin IVA/, '100')
    fireEvent.change(min, { target: { value: 'dos' } })
    const more = min.closest('details')!
    expect(more.open).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    await waitFor(() => expect(more.open).toBe(true))
    await waitFor(() => expect(document.activeElement).toBe(min))
    expect(http.post).not.toHaveBeenCalled()
  })
})

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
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
    http.get.mockImplementation(async (url: string) => ({ data: url === '/inventory/price-lists' ? [list] : [] }))
    http.post.mockRejectedValue(new Error('no importa'))
    renderWithRouter(<PartForm onSaved={vi.fn()} onCancel={vi.fn()} />)
    const more = (await screen.findByText('Más datos')).closest('details')!
    expect(more.open).toBe(false)
    type('Nombre', 'Balata')
    type(/Costo sin IVA/, '100')
    expect(await screen.findByText(/140\.00/, { selector: 'summary span' })).toBeTruthy()

    fireEvent.click(screen.getByText('Más datos'))
    type(/Ubicación/, 'Anaquel 1')
    type(/Avisar si quedan menos de/, '2')
    type(/^Código \(/, 'cap-1')
    type(/Tipo de pieza/, 'oem')
    type(/Código de barras/, '750123')
    type(/Clave SAT/, '25171700')
    type(/Clave de unidad SAT/, 'H87')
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
      satProductKey: '25171700',
      satUnitKey: 'H87',
      notes: 'Delantera',
      active: true,
      references: [{ kind: 'oe', brandName: 'Nissan', number: '41060-1HL0A' }],
    })
  })

  it('un error en "Más datos" lo abre y lleva el cursor ahí', async () => {
    http.get.mockResolvedValue({ data: [] })
    renderWithRouter(<PartForm defaultName="Balata" onSaved={vi.fn()} onCancel={vi.fn()} />)
    const sat = await screen.findByLabelText(/Clave SAT/)
    type(/Costo sin IVA/, '100')
    fireEvent.change(sat, { target: { value: '12' } })
    const more = sat.closest('details')!
    expect(more.open).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    await waitFor(() => expect(more.open).toBe(true))
    await waitFor(() => expect(document.activeElement).toBe(sat))
    expect(http.post).not.toHaveBeenCalled()
  })
})

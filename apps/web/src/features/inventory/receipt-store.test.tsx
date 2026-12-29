import type { Receipt } from '@erp/shared'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { ReceiptForm } from './receipt-form'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
const navigate = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => navigate,
}))

const id = (n: string) => `00000000-0000-4000-8000-0000000000${n}`
const user = { id: id('01'), name: 'Usuario' }
const receipt = (extra: object = {}) =>
  ({
    id: id('b1'), number: 5, status: 'draft', supplier: { id: id('02'), name: 'Refa Norte' }, supplierInvoice: null, receivedOn: '2026-12-01',
    paymentTerms: 'cash', dueOn: null, invoiceTotal: null, cfdiUuid: null, notes: null, total: '200.00', purchaseTotal: '232.00', paid: '0.00', lineCount: 1,
    createdBy: user, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', appliedBy: null, appliedAt: null, cancelledBy: null, cancelledAt: null, cancelReason: null,
    lines: [{ id: id('c1'), part: { id: id('a1'), code: 'R-1', name: 'Balata', brandName: null, partNumber: null, unit: 'piece' }, quantity: '2.000', unitCost: '100.0000', amount: '200.00' }],
    ...extra,
  }) as unknown as Receipt

/** Lo que responde la API al volver a leer la entrada. */
let current: Receipt
beforeEach(() => {
  current = receipt()
  http.get.mockImplementation(async (url: string) => ({ data: url === `/inventory/receipts/${current.id}` ? current : [] }))
  http.put.mockImplementation(async () => ({ data: receipt() }))
})
afterEach(() => {
  cleanup()
  for (const fn of [...Object.values(http), navigate]) fn.mockReset()
})

async function openAndConfirm(clicks = 1) {
  const onSaved = vi.fn()
  renderWithRouter(<ReceiptForm receipt={receipt()} onSaved={onSaved} onCancel={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Guardar y meter al almacén' }))
  expect(await screen.findByText('¿Meter 1 refacción al almacén?')).toBeTruthy()
  expect(http.put).not.toHaveBeenCalled()
  const button = screen.getByRole('button', { name: 'Meter al almacén' })
  for (let i = 0; i < clicks; i++) fireEvent.click(button)
  return onSaved
}

describe('guardar y meter al almacén', () => {
  it('confirma, guarda y mete una sola vez aunque se haga doble clic', async () => {
    http.post.mockImplementation(async () => ({ data: receipt({ status: 'applied' }) }))
    const onSaved = await openAndConfirm(2)
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(http.put).toHaveBeenCalledOnce()
    expect(http.post).toHaveBeenCalledOnce()
    expect(http.post.mock.calls[0]![0]).toBe(`/inventory/receipts/${current.id}/apply`)
  })

  it('si no se pudo meter, sale al borrador con el motivo: no se queda para capturarla otra vez', async () => {
    http.post.mockRejectedValue(new Error('sin red'))
    const onSaved = await openAndConfirm()
    await waitFor(() => expect(navigate).toHaveBeenCalledOnce())
    expect(navigate.mock.calls[0]![0]).toMatchObject({ to: '/receipts/$receiptId', params: { receiptId: current.id } })
    expect(navigate.mock.calls[0]![0].state.receiptNotStored).toBeTruthy()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('si la respuesta se perdió pero sí entraron, lo da por hecho', async () => {
    http.post.mockRejectedValue(new Error('sin red'))
    current = receipt({ status: 'applied' })
    const onSaved = await openAndConfirm()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(navigate).not.toHaveBeenCalled()
  })

  it('"Guardar borrador" no toca el almacén', async () => {
    const onSaved = vi.fn()
    renderWithRouter(<ReceiptForm receipt={receipt()} onSaved={onSaved} onCancel={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar borrador' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(http.post).not.toHaveBeenCalled()
  })
})

import { computeTotals, itemAmounts, type OrderDetail, type OrderDiscountInput } from '@erp/shared'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { QuoteSection } from './quote-section'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))

afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
})

const now = new Date()
const ITEM_ID = '00000000-0000-4000-8000-0000000000e1'

function makeOrder(
  rawItems: { kind: 'part' | 'labor'; laborMode: 'fixed' | 'hourly' | null; partId?: string | null; description: string; quantity: string; unitPrice: string; discountPercent: string }[] = [],
  discount: OrderDiscountInput = { type: 'none' },
): OrderDetail {
  const items = rawItems.map((i, n) => ({ ...i, partId: i.partId ?? null, serviceId: null, id: n === 0 ? ITEM_ID : `00000000-0000-4000-8000-00000000000${n}`, ...itemAmounts(i) }))
  return {
    id: '00000000-0000-4000-8000-000000000999',
    number: 7,
    status: 'reception',
    statusBeforeCancel: null,
    cancelReason: null,
    customerId: '00000000-0000-4000-8000-0000000000a1',
    customer: { id: '00000000-0000-4000-8000-0000000000a1', name: 'Ana', phone: '5511110000' },
    vehicleId: '00000000-0000-4000-8000-000000000123',
    vehicle: { id: '00000000-0000-4000-8000-000000000123', make: 'Nissan', model: 'Versa', year: 2019, plates: null, vin: null, unitNumber: null },
    mileage: 1000,
    fuelLevel: null,
    reason: null,
    belongings: [],
    otherBelongings: null,
    damageNotes: null,
    receivedBy: { id: '00000000-0000-4000-8000-0000000000c3', name: 'Recepción' }, diagnosis: null, mechanic: null, takenBy: null, quoteSentAt: null, statusChangedAt: new Date(), notes: [],
    total: '0.00',
    balance: '0.00',
    deliveredAt: null, invoice: null, wantsInvoice: null, saleGroup: null,
    createdAt: now,
    updatedAt: now,
    quote: { items, discount, totals: computeTotals(items, discount) },
  }
}

const balatas = {
  kind: 'part' as const,
  laborMode: null,
  partId: '00000000-0000-4000-8000-0000000000f1',
  serviceId: null,
  description: 'Balatas delanteras',
  quantity: '2.00',
  unitPrice: '350.00',
  discountPercent: '10.00',
}

/** La API devuelve la orden completa; se serializa como JSON (fechas en texto). */
const respond = (order: OrderDetail) => ({ data: JSON.parse(JSON.stringify(order)) })

const CUSTOMER_ID = '00000000-0000-4000-8000-0000000000a1'
const MAYOREO = '00000000-0000-4000-8000-0000000000d2'
const now2 = new Date().toISOString()

function mockWorkshop(laborRate = '400.00') {
  http.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
    if (url === `/customers/${CUSTOMER_ID}`) {
      return {
        data: { id: CUSTOMER_ID, name: 'Ana', phone: '5511110000', email: null, rfc: null, address: null, notes: null, priceListId: MAYOREO, legalName: null, taxRegime: null, postalCode: null, cfdiUse: null, createdAt: now2, updatedAt: now2 },
      }
    }
    // Sugerencias para el vehículo e historial: vacías en estas pruebas.
    if (url === '/inventory/parts/for-vehicle' || url.endsWith('/vehicle-parts')) return { data: [] }
    if (url === '/inventory/parts') {
      // El precio que se pide es el de la lista del cliente.
      expect(config?.params?.priceListId).toBe(MAYOREO)
      return {
        data: {
          items: [
            {
              id: balatas.partId,
              code: 'P-000001',
              name: 'Balatas delanteras',
              brand: null,
              partNumber: 'BD-1',
              origin: null,
              unit: 'set',
              shelfLocation: null,
              active: true,
              stock: '3.000',
              minStock: null,
              lastCost: '200.0000',
              price: '350.00',
              category: null,
            },
          ],
          total: 1,
          page: 1,
          perPage: 20,
        },
      }
    }
    if (url === '/workshop') {
      return {
        data: { id: '00000000-0000-4000-8000-000000000001', name: 'Taller', address: null, phone: null, email: null, rfc: null, legalName: null, taxRegime: null, postalCode: null, laborRate, quoteValidityDays: 15, quoteTerms: null, logoUpdatedAt: null, brandColor: null },
      }
    }
    throw new Error(`GET inesperado: ${url}`)
  })
}

const typeInto = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('QuoteSection', () => {
  it('muestra lo cotizado y los totales con IVA', async () => {
    renderWithRouter(<QuoteSection order={makeOrder([balatas])} editable />)
    expect(await screen.findByText('Balatas delanteras')).toBeTruthy()
    const totals = screen.getByLabelText('Totales')
    // 700 − 10% = 630; IVA 100.80; total 730.80
    expect(within(totals).getByText('$700.00')).toBeTruthy()
    expect(within(totals).getByText('-$70.00')).toBeTruthy()
    expect(within(totals).getByText('$100.80')).toBeTruthy()
    expect(within(totals).getByText('$730.80')).toBeTruthy()
  })

  it('la refacción se elige del catálogo con el precio de la lista del cliente', async () => {
    mockWorkshop()
    http.post.mockResolvedValue(respond(makeOrder([balatas])))
    renderWithRouter(<QuoteSection order={makeOrder()} editable />)
    fireEvent.click(await screen.findByRole('button', { name: 'Refacción' }))
    // El buscador aparece cuando carga el cliente (su lista de precios).
    fireEvent.change(await screen.findByLabelText('Refacción del catálogo'), { target: { value: 'bd-1' } })
    fireEvent.click(await screen.findByRole('button', { name: /Balatas delanteras BD-1/ }))
    expect((screen.getByLabelText('Descripción') as HTMLInputElement).value).toBe('Balatas delanteras BD-1')
    typeInto('Cantidad', '2')
    typeInto('Descuento % (opcional)', '10')
    expect(await screen.findByText('$630.00')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar a la cotización' }))
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Agregar a la cotización' })).toBeNull())
    expect(http.post).toHaveBeenCalledWith('/orders/00000000-0000-4000-8000-000000000999/items', {
      kind: 'part',
      laborMode: null,
      partId: balatas.partId,
      serviceId: null,
      description: 'Balatas delanteras BD-1',
      quantity: '2.00',
      unitPrice: '350.00',
      discountPercent: '10.00',
    })
  })

  it('sin elegir refacción no se agrega nada', async () => {
    mockWorkshop()
    renderWithRouter(<QuoteSection order={makeOrder()} editable />)
    fireEvent.click(await screen.findByRole('button', { name: 'Refacción' }))
    typeInto('Descripción', 'Algo')
    typeInto('Precio unitario (sin IVA)', '10')
    fireEvent.click(screen.getByRole('button', { name: 'Agregar a la cotización' }))
    expect(await screen.findByText('Elige la refacción del catálogo')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('mano de obra por horas propone la tarifa del taller', async () => {
    mockWorkshop('450.00')
    renderWithRouter(<QuoteSection order={makeOrder()} editable />)
    fireEvent.click(await screen.findByRole('button', { name: 'Mano de obra' }))
    // La tarifa llega con los datos del taller (en la app, la ruta los precarga).
    await waitFor(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Por horas' }))
      expect((screen.getByLabelText('Tarifa por hora (sin IVA)') as HTMLInputElement).value).toBe('450.00')
    })
    expect(screen.getByLabelText('Horas')).toBeTruthy()
  })

  it('quitar pide confirmación', async () => {
    http.delete.mockResolvedValue(respond(makeOrder()))
    renderWithRouter(<QuoteSection order={makeOrder([balatas])} editable />)
    fireEvent.click(await screen.findByRole('button', { name: 'Quitar Balatas delanteras' }))
    expect(http.delete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar' }))
    await waitFor(() => expect(http.delete).toHaveBeenCalledWith(`/orders/00000000-0000-4000-8000-000000000999/items/${ITEM_ID}`))
  })

  it('aplica un descuento general', async () => {
    http.put.mockResolvedValue(respond(makeOrder([balatas], { type: 'amount', value: '100.00' })))
    renderWithRouter(<QuoteSection order={makeOrder([balatas])} editable />)
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar descuento' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Monto' }))
    typeInto('Monto de descuento', '$100')
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    await waitFor(() =>
      expect(http.put).toHaveBeenCalledWith('/orders/00000000-0000-4000-8000-000000000999/discount', {
        type: 'amount',
        value: '100.00',
      }),
    )
  })

  it('una orden cerrada solo se consulta', async () => {
    renderWithRouter(<QuoteSection order={makeOrder([balatas])} editable={false} />)
    expect(await screen.findByText('Balatas delanteras')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Refacción' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Quitar/ })).toBeNull()
  })
})

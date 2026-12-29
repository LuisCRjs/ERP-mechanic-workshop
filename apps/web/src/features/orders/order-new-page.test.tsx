import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '@/test/render-with-router'
import { OrderNewPage } from './order-new-page'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))

afterEach(() => {
  cleanup()
  http.get.mockReset()
  http.post.mockReset()
})

const now = new Date().toISOString()
const ana = { id: '00000000-0000-4000-8000-0000000000a1', name: 'Ana López', phone: '5511110000' }
const anaFull = { ...ana, email: null, rfc: null, address: null, notes: null, priceListId: null, legalName: null, taxRegime: null, postalCode: null, cfdiUse: null, createdAt: now, updatedAt: now }
const versa = {
  id: '00000000-0000-4000-8000-000000000123',
  customerId: ana.id,
  customer: ana,
  makeId: '00000000-0000-4000-8000-0000000000f8',
  modelId: '00000000-0000-4000-8000-0000000000f9',
  plates: 'ABC123D',
  vin: null,
  unitNumber: null,
  make: 'Nissan',
  model: 'Versa',
  year: 2019,
  color: null,
  engine: null,
  notes: null,
  createdAt: now,
  updatedAt: now,
}
const order = (extra: object = {}) => ({
  id: '00000000-0000-4000-8000-000000000999',
  number: 7,
  status: 'reception',
  statusBeforeCancel: null,
  cancelReason: null,
  customerId: ana.id,
  customer: ana,
  vehicleId: versa.id,
  vehicle: { id: versa.id, make: 'Nissan', model: 'Versa', year: 2019, plates: 'ABC123D', vin: null, unitNumber: null },
  mileage: 90000,
  fuelLevel: 'half',
  reason: null,
  belongings: [],
  otherBelongings: null,
  damageNotes: null,
  receivedBy: { id: '00000000-0000-4000-8000-0000000000c3', name: 'Recepción' }, diagnosis: null, mechanic: null, takenBy: null, quoteSentAt: null, statusChangedAt: new Date(),
  total: '0.00',
  balance: '0.00',
  deliveredAt: null, invoice: null, wantsInvoice: null, saleGroup: null,
  createdAt: now,
  updatedAt: now,
  ...extra,
})
const list = (items: object[]) => ({ data: { items, total: items.length, page: 1, perPage: 20 } })

/** API simulada: vehículos, clientes y órdenes según la URL y los filtros. */
function mockApi({ history = [] as object[] } = {}) {
  http.get.mockImplementation(async (url: string, config?: { params?: Record<string, string> }) => {
    const params = config?.params ?? {}
    if (url === '/vehicles') return list(params.customerId === ana.id || params.q === 'abc' ? [versa] : [])
    if (url === '/customers') return list(params.q === 'ana' ? [anaFull] : [])
    if (url === '/orders') return list(params.vehicleId === versa.id ? history : [])
    throw new Error(`GET inesperado: ${url}`)
  })
}

function renderPage() {
  const onCreated = vi.fn()
  renderWithRouter(<OrderNewPage onCreated={onCreated} onCancel={() => {}} />)
  return { onCreated }
}

const typeInto = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

/** El buscador espera 250 ms antes de consultar; `findBy…` espera hasta 1 s. */
async function search(text: string) {
  typeInto('Buscar vehículo o cliente', text)
}

function fillReception() {
  typeInto('Motivo (opcional)', 'Servicio de 90,000 km')
  typeInto('Kilometraje', '95,000')
}

/** Abre la sección contraída y elige el nivel de gasolina. */
function pickFuel(label: string) {
  fireEvent.click(screen.getByText('Gasolina, objetos y golpes'))
  fireEvent.click(screen.getByLabelText(label))
}

describe('OrderNewPage', () => {
  it('valida antes de llamar al servidor: solo vehículo y kilometraje son obligatorios', async () => {
    mockApi()
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Crear orden' }))
    expect(await screen.findByText('Elige un vehículo')).toBeTruthy()
    expect(screen.getByText('El kilometraje es obligatorio')).toBeTruthy()
    expect(screen.queryByText(/gasolina/i, { selector: 'p.text-destructive' })).toBeNull()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('los detalles empiezan contraídos y su resumen refleja lo capturado', async () => {
    mockApi()
    renderPage()
    const details = (await screen.findByText('Gasolina, objetos y golpes')).closest('details')!
    expect(details.open).toBe(false)
    expect(screen.getByText('Sin datos')).toBeTruthy()
    pickFuel('3/4')
    fireEvent.click(screen.getByLabelText('Gato'))
    expect(details.open).toBe(true)
    expect(await screen.findByText('Gasolina 3/4 · 1 objeto')).toBeTruthy()
  })

  it('elige un vehículo registrado; avisa del último kilometraje y de órdenes abiertas', async () => {
    mockApi({ history: [order({ mileage: 100000 })] })
    http.post.mockResolvedValue({ data: order({ number: 8 }) })
    const { onCreated } = renderPage()
    await screen.findByLabelText('Buscar vehículo o cliente')
    await search('abc')
    fireEvent.click(await screen.findByRole('button', { name: /Nissan Versa 2019/ }))

    expect((await screen.findByText('Última visita')).nextElementSibling?.textContent).toBe('100,000 km')
    expect(screen.getByText(/ya tiene una orden abierta/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'OS-000007' })).toBeTruthy()

    fillReception()
    expect(screen.getByText(/Es menor que el último registrado/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(http.post).toHaveBeenCalledWith('/orders', {
      vehicle: { mode: 'existing', id: versa.id },
      reason: 'Servicio de 90,000 km',
      mileage: 95000,
      fuelLevel: null,
      belongings: [],
      otherBelongings: null,
      damageNotes: null,
    })
  })

  it('busca por cliente y muestra sus vehículos', async () => {
    mockApi()
    renderPage()
    await screen.findByLabelText('Buscar vehículo o cliente')
    await search('ana')
    fireEvent.click(await screen.findByRole('button', { name: /Ana López/ }))
    expect(await screen.findByText(/Vehículos de/)).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: /Nissan Versa 2019/ }))
    expect(await screen.findByRole('button', { name: 'Cambiar vehículo' })).toBeTruthy()
  })

  it('da de alta vehículo y cliente nuevos junto con la orden; muestra en su campo el error del servidor', async () => {
    mockApi()
    http.post.mockRejectedValueOnce(
      new AxiosError('409', '409', undefined, undefined, {
        data: { error: 'Duplicado', fields: { 'vehicle.data.plates': ['Ya existe un vehículo con esas placas'] } },
        status: 409,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Dar de alta un vehículo/ }))
    typeInto('Marca', 'Mazda')
    typeInto('Modelo', '3')
    typeInto('Placas (opcional)', 'xyz-987')
    fireEvent.click(screen.getByRole('button', { name: /Dar de alta un cliente/ }))
    typeInto('Nombre o razón social', 'Carla Nueva')
    typeInto('Teléfono', '55 9988 7766')
    typeInto('Dirección (opcional)', 'Calle 1')
    fillReception()
    pickFuel('1/2')
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden' }))

    expect(await screen.findByText('Ya existe un vehículo con esas placas')).toBeTruthy()
    expect(http.post).toHaveBeenCalledWith(
      '/orders',
      expect.objectContaining({
        vehicle: {
          mode: 'new',
          data: expect.objectContaining({
            make: 'Mazda',
            model: '3',
            plates: 'XYZ987',
            owner: {
              mode: 'new',
              data: { name: 'Carla Nueva', phone: '5599887766', email: null, rfc: null, address: 'Calle 1', notes: null, legalName: null, taxRegime: null, postalCode: null, cfdiUse: null },
            },
          }),
        },
      }),
    )
  })

  it('el vehículo nuevo exige dueño', async () => {
    mockApi()
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Dar de alta un vehículo/ }))
    typeInto('Marca', 'Mazda')
    typeInto('Modelo', '3')
    fillReception()
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden' }))
    expect(await screen.findByText('Elige un cliente')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VehicleDialog } from './vehicle-dialog'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))

beforeEach(() => {
  // Catálogo de marcas y modelos (sugerencias): vacío en estas pruebas.
  http.get.mockImplementation(async (url: string) => (url.startsWith('/vehicles/m') ? { data: [] } : { data: undefined }))
})

afterEach(() => {
  cleanup()
  http.get.mockReset()
  http.post.mockReset()
  http.put.mockReset()
})

const ana = { id: '00000000-0000-4000-8000-0000000000a1', name: 'Ana López', phone: '5511110000' }
const beto = { id: '00000000-0000-4000-8000-0000000000b2', name: 'Beto Ruiz', phone: '5522220000' }

const saved = {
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
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}

function renderDialog(props: Partial<Parameters<typeof VehicleDialog>[0]> = {}) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VehicleDialog open onClose={onClose} {...props} />
    </QueryClientProvider>,
  )
  return { onClose }
}

const typeInto = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

const apiError = (status: number, data: object) =>
  new AxiosError(String(status), String(status), undefined, undefined, {
    data,
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  })

describe('VehicleDialog', () => {
  it('valida antes de llamar al servidor (incluido el dueño)', async () => {
    renderDialog()
    typeInto('Año (opcional)', '1900')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    expect(await screen.findByText('La marca es obligatoria')).toBeTruthy()
    expect(screen.getByText('El modelo es obligatorio')).toBeTruthy()
    expect(screen.getByText('Elige un cliente')).toBeTruthy()
    expect(screen.getByText('El año debe ser 1950 o posterior')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('desde la ficha del cliente, el dueño ya viene puesto y manda datos normalizados', async () => {
    http.post.mockResolvedValue({ data: saved })
    const { onClose } = renderDialog({ customer: ana })
    expect(screen.getByText('Ana López')).toBeTruthy()
    typeInto('Marca', ' Nissan ')
    typeInto('Modelo', 'Versa')
    typeInto('Año (opcional)', '2019')
    typeInto('Placas (opcional)', 'abc-123-d')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(http.post).toHaveBeenCalledWith('/vehicles', {
      customerId: ana.id,
      plates: 'ABC123D',
      vin: null,
      unitNumber: null,
      make: 'Nissan',
      model: 'Versa',
      year: 2019,
      color: null,
      engine: null,
      notes: null,
    })
  })

  it('al editar se puede reasignar a otro cliente', async () => {
    http.get.mockImplementation(async (url: string) => url.startsWith('/vehicles/m') ? { data: [] } : { data: {
        items: [{ ...beto, email: null, rfc: null, address: null, notes: null, priceListId: null, legalName: null, taxRegime: null, postalCode: null, cfdiUse: null, createdAt: saved.createdAt, updatedAt: saved.updatedAt }],
        total: 1,
        page: 1,
        perPage: 20,
      }, })
    http.put.mockResolvedValue({ data: { ...saved, customerId: beto.id, customer: beto } })
    const vehicle = { ...saved, createdAt: new Date(), updatedAt: new Date() }
    const { onClose } = renderDialog({ vehicle })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    typeInto('Dueño', 'beto')
    fireEvent.click(await screen.findByRole('button', { name: /Beto Ruiz/ }))
    expect(screen.getByText(/El vehículo pasará a Beto Ruiz/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(http.put).toHaveBeenCalledWith(
      `/vehicles/${saved.id}`,
      expect.objectContaining({ customerId: beto.id, plates: 'ABC123D', year: 2019 }),
    )
  })

  it('muestra en el campo el error de placas duplicadas', async () => {
    http.post.mockRejectedValue(
      apiError(409, { error: 'Duplicado', fields: { plates: ['Ya existe un vehículo con esas placas'] } }),
    )
    const { onClose } = renderDialog({ customer: ana })
    typeInto('Marca', 'Nissan')
    typeInto('Modelo', 'Versa')
    typeInto('Placas (opcional)', 'ABC123D')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    expect(await screen.findByText('Ya existe un vehículo con esas placas')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })
})

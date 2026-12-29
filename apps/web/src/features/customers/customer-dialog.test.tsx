import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomerDialog } from './customer-dialog'

const http = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))

afterEach(() => {
  cleanup()
  http.post.mockReset()
  http.put.mockReset()
})

const saved = {
  id: '00000000-0000-4000-8000-000000000123',
  name: 'Juan Pérez',
  phone: '5512345678',
  email: null,
  rfc: 'PEPJ800101AB1',
  address: null,
  notes: null,
  priceListId: null, legalName: null, taxRegime: null, postalCode: null, cfdiUse: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}

function renderDialog(props: Partial<Parameters<typeof CustomerDialog>[0]> = {}) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CustomerDialog open onClose={onClose} {...props} />
    </QueryClientProvider>,
  )
  return { onClose }
}

function typeInto(label: string, valor: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: valor } })
}

describe('CustomerDialog', () => {
  it('valida con el esquema compartido antes de llamar al servidor', async () => {
    renderDialog()
    typeInto('Teléfono', '123')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    expect(await screen.findByText('Mínimo 2 caracteres')).toBeTruthy()
    expect(screen.getByText('Teléfono inválido (10 dígitos)')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('manda los datos normalizados y cierra', async () => {
    http.post.mockResolvedValue({ data: saved })
    const { onClose } = renderDialog()
    typeInto('Nombre o razón social', '  Juan Pérez ')
    typeInto('Teléfono', '(55) 1234-5678')
    typeInto('RFC (opcional)', 'pepj800101ab1')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(http.post).toHaveBeenCalledWith('/customers', {
      name: 'Juan Pérez',
      phone: '5512345678',
      email: null,
      rfc: 'PEPJ800101AB1',
      address: null,
      notes: null,
      priceListId: null, legalName: null, taxRegime: null, postalCode: null, cfdiUse: null,
    })
  })

  it('al editar precarga los datos y usa PUT', async () => {
    http.put.mockResolvedValue({ data: saved })
    const customer = { ...saved, createdAt: new Date(), updatedAt: new Date() }
    const { onClose } = renderDialog({ customer })
    expect((screen.getByLabelText('Nombre o razón social') as HTMLInputElement).value).toBe('Juan Pérez')
    typeInto('Notas (opcional)', 'Prefiere WhatsApp')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(http.put).toHaveBeenCalledWith(
      `/customers/${saved.id}`,
      expect.objectContaining({ notes: 'Prefiere WhatsApp', email: null }),
    )
  })

  it('muestra en cada campo los errores que devuelve la API', async () => {
    const response = {
      data: { error: 'Datos inválidos', fields: { phone: ['Ese teléfono no existe'] } },
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      config: { headers: new AxiosHeaders() },
    }
    http.post.mockRejectedValue(new AxiosError('400', '400', undefined, undefined, response))
    const { onClose } = renderDialog()
    typeInto('Nombre o razón social', 'Juan')
    typeInto('Teléfono', '5512345678')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    expect(await screen.findByText('Ese teléfono no existe')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })
})

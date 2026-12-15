import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClienteDialog } from './cliente-dialog'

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

const guardado = {
  id: '00000000-0000-4000-8000-000000000123',
  nombre: 'Juan Pérez',
  telefono: '5512345678',
  email: null,
  rfc: 'PEPJ800101AB1',
  direccion: null,
  notas: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}

function renderizar(props: Partial<Parameters<typeof ClienteDialog>[0]> = {}) {
  const onCerrar = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ClienteDialog abierto onCerrar={onCerrar} {...props} />
    </QueryClientProvider>,
  )
  return { onCerrar }
}

function escribir(etiqueta: string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } })
}

describe('ClienteDialog', () => {
  it('valida con el esquema compartido antes de llamar al servidor', async () => {
    renderizar()
    escribir('Teléfono', '123')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    expect(await screen.findByText('Mínimo 2 caracteres')).toBeTruthy()
    expect(screen.getByText('Teléfono inválido (10 dígitos)')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('manda los datos normalizados y cierra', async () => {
    http.post.mockResolvedValue({ data: guardado })
    const { onCerrar } = renderizar()
    escribir('Nombre o razón social', '  Juan Pérez ')
    escribir('Teléfono', '(55) 1234-5678')
    escribir('RFC (opcional)', 'pepj800101ab1')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    expect(http.post).toHaveBeenCalledWith('/clientes', {
      nombre: 'Juan Pérez',
      telefono: '5512345678',
      email: null,
      rfc: 'PEPJ800101AB1',
      direccion: null,
      notas: null,
    })
  })

  it('al editar precarga los datos y usa PUT', async () => {
    http.put.mockResolvedValue({ data: guardado })
    const cliente = { ...guardado, createdAt: new Date(), updatedAt: new Date() }
    const { onCerrar } = renderizar({ cliente })
    expect((screen.getByLabelText('Nombre o razón social') as HTMLInputElement).value).toBe('Juan Pérez')
    escribir('Notas (opcional)', 'Prefiere WhatsApp')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    expect(http.put).toHaveBeenCalledWith(
      `/clientes/${guardado.id}`,
      expect.objectContaining({ notas: 'Prefiere WhatsApp', email: null }),
    )
  })

  it('muestra en cada campo los errores que devuelve la API', async () => {
    const respuesta = {
      data: { error: 'Datos inválidos', campos: { telefono: ['Ese teléfono no existe'] } },
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      config: { headers: new AxiosHeaders() },
    }
    http.post.mockRejectedValue(new AxiosError('400', '400', undefined, undefined, respuesta))
    const { onCerrar } = renderizar()
    escribir('Nombre o razón social', 'Juan')
    escribir('Teléfono', '5512345678')
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }))
    expect(await screen.findByText('Ese teléfono no existe')).toBeTruthy()
    expect(onCerrar).not.toHaveBeenCalled()
  })
})

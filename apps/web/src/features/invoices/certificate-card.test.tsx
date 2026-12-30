import type { CsdStatus } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CertificateCard } from './certificate-card'

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))

const certificate = { rfc: 'CACX7605101P8', serialNumber: '30001000000500003416', expiresAt: new Date('2099-01-15T18:00:00Z') }
function show(status: CsdStatus) {
  http.get.mockResolvedValue({ data: status })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CertificateCard />
    </QueryClientProvider>,
  )
}
const choose = (label: string, name: string) => fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(['x'], name)] } })

afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
})

describe('CertificateCard', () => {
  it('con la clave de prueba enseña el certificado pero no deja subirlo', async () => {
    show({ ready: true, canUpload: false, certificate })
    expect(await screen.findByText('30001000000500003416')).toBeTruthy()
    expect(screen.getByText('Se puede subir cuando se conecte la clave real de Facturapi.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('revisa que cada archivo vaya en su lugar y lo sube', async () => {
    show({ ready: true, canUpload: true, certificate: null })
    fireEvent.click(await screen.findByRole('button', { name: 'Subir certificado' }))
    expect(await screen.findByText('Elige el archivo .cer')).toBeTruthy()
    choose('Certificado (.cer)', 'csd.key')
    choose('Llave privada (.key)', 'CSD.KEY')
    fireEvent.change(screen.getByLabelText('Contraseña de la llave privada'), { target: { value: 'mala' } })
    fireEvent.click(screen.getByRole('button', { name: 'Subir certificado' }))
    expect(await screen.findByText('Ese no es el archivo .cer')).toBeTruthy()
    expect(http.put).not.toHaveBeenCalled()

    choose('Certificado (.cer)', 'csd.cer')
    http.put.mockRejectedValueOnce(
      new AxiosError('400', '400', undefined, undefined, {
        data: { error: 'Ese certificado ya venció', fields: { cer: ['Ese certificado ya venció'] } },
        status: 400, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Subir certificado' }))
    expect(await screen.findByText('Ese certificado ya venció')).toBeTruthy()

    http.put.mockResolvedValue({ data: { ready: true, canUpload: true, certificate } })
    fireEvent.click(screen.getByRole('button', { name: 'Subir certificado' }))
    expect(await screen.findByText('CACX7605101P8')).toBeTruthy()
    const form = http.put.mock.lastCall![1] as FormData
    expect([(form.get('cer') as File).name, (form.get('key') as File).name, form.get('password')]).toEqual(['csd.cer', 'CSD.KEY', 'mala'])
    await waitFor(() => expect(screen.queryByLabelText('Contraseña de la llave privada')).toBeNull())
    expect(screen.getByRole('button', { name: 'Reemplazar certificado' })).toBeTruthy()
  })
})

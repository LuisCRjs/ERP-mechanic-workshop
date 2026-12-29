import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/lib/api'
import { HealthAlert } from './health-alert'

function renderAlert() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <HealthAlert />
    </QueryClientProvider>,
  )
  return client
}
const health = (db: 'ok' | 'error') => ({
  data: { status: db === 'ok' ? 'ok' : 'degraded', db, version: '1.2.3', time: new Date().toISOString() },
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('HealthAlert', () => {
  it('si todo funciona no se ve nada', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(health('ok'))
    const client = renderAlert()
    await waitFor(() => expect(client.getQueryState(['health'])?.status).toBe('success'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('avisa si la base no responde', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(health('error'))
    renderAlert()
    expect(await screen.findByText('No se puede abrir la información del taller')).toBeTruthy()
  })

  it('avisa si la petición falla', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Network Error'))
    renderAlert()
    expect(await screen.findByText('El sistema no responde')).toBeTruthy()
  })

  it('trata una respuesta con forma inválida como error', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { hello: 'world' } })
    renderAlert()
    expect(await screen.findByText('El sistema no responde')).toBeTruthy()
  })
})

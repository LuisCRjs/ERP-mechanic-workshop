import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/lib/api'
import { HealthCard } from './health-card'

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <HealthCard />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('HealthCard', () => {
  it('muestra API en línea y BD conectada', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { status: 'ok', db: 'ok', version: '1.2.3', time: new Date().toISOString() },
    })
    renderCard()
    expect(await screen.findByText('Conectada')).toBeTruthy()
    expect(screen.getByText('En línea')).toBeTruthy()
    expect(screen.getByText('1.2.3')).toBeTruthy()
  })

  it('muestra BD sin conexión cuando la API responde degraded', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { status: 'degraded', db: 'error', version: '1.2.3', time: new Date().toISOString() },
    })
    renderCard()
    expect(await screen.findByText('Sin conexión')).toBeTruthy()
  })

  it('muestra API sin respuesta si la petición falla', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Network Error'))
    renderCard()
    expect(await screen.findByText('Sin respuesta')).toBeTruthy()
  })

  it('trata una respuesta con forma inválida como error', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { hello: 'world' } })
    renderCard()
    expect(await screen.findByText('Sin respuesta')).toBeTruthy()
  })
})

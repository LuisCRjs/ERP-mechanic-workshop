import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { orderQueryOptions } from '@/features/orders/api'
import { workshopQueryOptions } from '@/features/workshop/api'
import { PageTitle } from './page-title'

afterEach(cleanup)

function show(path: string) {
  const root = createRootRoute({ component: () => (<><PageTitle /><Outlet /></>) })
  const routes = ['/', '/orders', '/orders/$orderId', '/orders/$orderId/edit'].map((p) => createRoute({ getParentRoute: () => root, path: p }))
  const router = createRouter({ routeTree: root.addChildren(routes), history: createMemoryHistory({ initialEntries: [path] }) })
  const qc = new QueryClient()
  render(<QueryClientProvider client={qc}><RouterProvider router={router} /></QueryClientProvider>)
  return { qc, router }
}

describe('título de la pestaña', () => {
  it('dice la pantalla y el nombre del taller', async () => {
    const { qc, router } = show('/')
    await waitFor(() => expect(document.title).toBe('Inicio · ERP Taller'))
    act(() => void qc.setQueryData(workshopQueryOptions.queryKey, { name: 'Taller Principal' } as never))
    await waitFor(() => expect(document.title).toBe('Inicio · Taller Principal'))
    await act(() => router.navigate({ to: '/orders' as never }))
    await waitFor(() => expect(document.title).toBe('Órdenes · Taller Principal'))
  })

  it('en la orden lleva el folio, sin volver a pedirla', async () => {
    const { qc, router } = show('/orders/o1')
    await waitFor(() => expect(document.title).toBe('Orden · ERP Taller'))
    act(() => void qc.setQueryData(orderQueryOptions('o1').queryKey, { number: 4 } as never))
    await waitFor(() => expect(document.title).toBe('OS-000004 · ERP Taller'))
    await act(() => router.navigate({ to: '/orders/o1/edit' as never }))
    await waitFor(() => expect(document.title).toBe('Editar OS-000004 · ERP Taller'))
  })
})

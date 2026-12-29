import { createRouter } from '@tanstack/react-router'
import { isAxiosError } from 'axios'
import { sessionQueryOptions } from '@/features/auth/session'
import type { ExpenseFromInvoice } from '@/features/expenses/expense-form'
import type { CfdiInvoice } from '@/features/inventory/cfdi'
import { api } from '@/lib/api'
import { queryClient } from '@/lib/query-client'
import { routeTree } from './routeTree.gen'

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  // TanStack Query maneja la caché; el router siempre llama a los loaders.
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
  /** Datos que una pantalla le pasa a otra al navegar (no van en la URL). */
  interface HistoryState {
    /** Factura (o parte) que la entrada manda a registrar como gasto. */
    expenseFromInvoice?: ExpenseFromInvoice
    /** La entrada se guardó, pero sus piezas no entraron al almacén: por qué. */
    receiptNotStored?: string
    /** Nota de crédito (CFDI tipo E) que se cargó en la entrada o el gasto, para registrarla. */
    creditNoteFromInvoice?: CfdiInvoice
  }
}

// Si la sesión expira o se revoca (p. ej. el admin desactiva al usuario), volver al login.
api.interceptors.response.use(undefined, (err) => {
  if (isAxiosError(err) && err.response?.status === 401 && router.state.location.pathname !== '/login') {
    queryClient.setQueryData(sessionQueryOptions.queryKey, null)
    void router.navigate({ to: '/login', search: { redirect: router.state.location.href } })
  }
  return Promise.reject(err)
})

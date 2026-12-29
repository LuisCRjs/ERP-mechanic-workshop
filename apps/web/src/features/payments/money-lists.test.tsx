import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PayablesPage } from '@/features/suppliers/payables-page'
import { today } from '@/lib/dates'
import { CollectionsPage } from './collections-page'
import { ReceivablesPage, sinceDelivery } from './receivables-page'

const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, params: _p, search: _s, ...props }: { to: string; params?: unknown; search?: unknown; children: ReactNode }) => <a href={to} {...props} />,
}))

const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const replies = (map: Record<string, unknown>) => http.get.mockImplementation(async (url: string) => ({ data: map[url] ?? [] }))
const show = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)
const total = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling!

afterEach(() => {
  cleanup()
  http.get.mockReset()
})

const payable = (overdue: boolean) => ({
  kind: 'receipt', documentId: uid(1), documentNumber: 1, supplier: { id: uid(2), name: 'El Tornillo' }, supplierInvoice: 'A-1',
  date: '2020-01-01', dueOn: overdue ? '2020-01-10' : today(), total: '1000.00', paid: '100.00', credited: '50.00', balance: '850.00', overdue,
})

describe('Por pagar', () => {
  it('lo vencido va en rojo solo si hay algo vencido', async () => {
    replies({ '/suppliers/payables': [payable(false)] })
    show(<PayablesPage />)
    await screen.findByRole('table')
    expect(total('Ya venció').textContent).toBe('$0.00')
    expect(total('Ya venció').className).not.toContain('destructive')
    cleanup()
    replies({ '/suppliers/payables': [payable(true)] })
    show(<PayablesPage />)
    await screen.findByRole('table')
    expect(total('Ya venció').className).toContain('destructive')
  })

  it('el renglón abre al proveedor y Pagado junta pagos y notas de crédito', async () => {
    replies({ '/suppliers/payables': [payable(true)] })
    show(<PayablesPage />)
    const table = within(await screen.findByRole('table'))
    expect(table.getByRole('link', { name: 'El Tornillo' }).getAttribute('href')).toBe('/suppliers/$supplierId')
    expect(table.getByText('$150.00')).toBeTruthy()
    expect(table.getByText('$50.00 con notas de crédito')).toBeTruthy()
  })

  it('sin deudas lo dice', async () => {
    replies({})
    show(<PayablesPage />)
    expect(await screen.findByText('No le debes a nadie')).toBeTruthy()
  })
})

describe('Por cobrar', () => {
  it('avisa del atraso con palabras', () => {
    expect(sinceDelivery(25)).toBe('Atrasada, 25 días')
    expect(sinceDelivery(14)).toBe('Hace 14 días')
    expect(sinceDelivery(1)).toBe('Ayer')
    expect(sinceDelivery(0)).toBe('Hoy')
  })
  it('sin adeudos lo dice', async () => {
    replies({})
    show(<ReceivablesPage />)
    expect(await screen.findByText('Nadie te debe')).toBeTruthy()
  })
})

describe('Cobros', () => {
  const zero = { collected: '0.00', refunded: '0.00', net: '0.00' }
  const payment = {
    id: uid(3), orderId: uid(4), orderNumber: 7, customer: { id: uid(5), name: 'Ana' }, kind: 'payment', paidOn: '2026-12-28', method: 'cash', account: null,
    amount: '500.00', reference: null, notes: null, createdBy: { id: uid(6), name: 'Laura' }, createdAt: '2026-12-28T18:00:00Z',
    cancelled: false, cancelReason: null, cancelledAt: null,
  }
  it('muestra las formas de pago usadas y resume las demás', async () => {
    const sum = { collected: '500.00', refunded: '0.00', net: '500.00' }
    replies({
      '/payments': {
        from: '2026-12-28', to: '2026-12-28', payments: [payment], total: sum,
        byMethod: [{ method: 'transfer', ...zero }, { method: 'cash', ...sum }, { method: 'check', ...zero }, { method: 'card', ...zero }],
      },
    })
    show(<CollectionsPage filters={{}} onSearch={() => {}} />)
    expect((await screen.findByText('Quedó en total')).nextElementSibling!.textContent).toBe('$500.00')
    expect(total('Efectivo').textContent).toBe('$500.00')
    expect(screen.getByText('Sin cobros con transferencia, cheque o tarjeta.')).toBeTruthy()
  })
  it('un día sin cobros lo dice', async () => {
    replies({ '/payments': { from: '2026-12-28', to: '2026-12-28', payments: [], byMethod: [], total: zero } })
    show(<CollectionsPage filters={{}} onSearch={() => {}} />)
    expect(await screen.findByText('No hubo cobros este día')).toBeTruthy()
  })
})

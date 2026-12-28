import type { CfdiMatch } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExpenseForm } from '@/features/expenses/expense-form'
import type { CfdiInvoice } from '@/features/inventory/cfdi'
import { ReceiptForm } from '@/features/inventory/receipt-form'
import { CreditNoteForm } from './credit-note-form'
import { invoiceTax, proposedDueOn } from './supplier-document'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
vi.mock('@/features/auth/session', () => ({ useCurrentUser: () => ({ id: 'u1', name: 'Usuario', email: 'u@x.com', workshopId: 'w1', role: 'admin' }) }))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => vi.fn(),
}))

const supplier = {
  id: '00000000-0000-4000-8000-000000000001', name: 'Refa Norte', legalName: null, rfc: 'RNO010101AB1', phone: null, email: null, contactName: null,
  creditDays: 15, notes: null, active: true, isCounter: false, balance: '0.00', overdue: '0.00', credit: '0.00', createdAt: new Date(), updatedAt: new Date(),
}
const match: CfdiMatch = { supplier: { id: supplier.id, name: supplier.name, active: true, creditDays: 15 }, duplicate: null, lines: [] }
const invoice: CfdiInvoice = {
  type: 'I', uuid: null, invoice: 'A-1', issuedOn: '2026-11-03', issuer: { rfc: 'RNO010101AB1', name: 'Refa Norte' }, receiverRfc: null, total: '1200.00',
  relatedUuids: [], source: 'xml',
  lines: [{ code: null, description: 'Gasolina', quantity: '1', unitCost: '1000.0000', unit: null, satProductKey: null, satUnitKey: null }],
} as CfdiInvoice

beforeEach(() => {
  http.get.mockImplementation(async (url: string) => {
    if (url === `/suppliers/${supplier.id}`) return { data: JSON.parse(JSON.stringify(supplier)) }
    if (url === '/suppliers') return { data: JSON.parse(JSON.stringify({ items: [supplier], total: 1, page: 1, perPage: 20 })) }
    return { data: [] }
  })
  http.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/cfdi-match')) return { data: match }
    throw new Error(`sin respuesta: ${url}`)
  })
})
afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
})

const show = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)
const done = { onSaved: vi.fn(), onCancel: vi.fn() }

describe('reglas de la factura', () => {
  it('vence según el plazo; sin plazo conocido, a 30 días; de contado, nunca', () => {
    expect(proposedDueOn('2026-11-03', 'credit', 15)).toBe('2026-11-18')
    expect(proposedDueOn('2026-11-03', 'credit', null)).toBe('2026-12-03')
    expect(proposedDueOn('2026-11-03', 'cash', 15)).toBeNull()
    expect(proposedDueOn('', 'credit', 15)).toBeNull()
  })
  it('el IVA es lo que falta para el total; si no cuadra, 16%', () => {
    expect(invoiceTax('1200.00', ['600.00', '400.00'])).toBe('200.00')
    expect(invoiceTax('900.00', ['1000.00'])).toBe('160.00')
  })
})

describe('captura de documentos de proveedor', () => {
  it('el gasto desde factura vence contando desde la fecha de la factura', async () => {
    show(<ExpenseForm fromInvoice={{ invoice }} {...done} />)
    const due = (await screen.findByLabelText('Vence')) as HTMLInputElement
    expect(due.value).toBe('2026-11-18')
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-11-03')
    expect((screen.getByLabelText('IVA') as HTMLInputElement).value).toBe('200.00')
  })

  it('al quitar el proveedor de un gasto no se guarda con el anterior', async () => {
    show(<ExpenseForm fromInvoice={{ invoice }} {...done} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar' }))
    http.post.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar gasto' }))
    await waitFor(() => expect(screen.getByLabelText('Proveedor').getAttribute('aria-invalid')).toBe('true'))
    expect(http.post).not.toHaveBeenCalled()
  })

  it('al quitar el proveedor de una entrada no se guarda con el anterior', async () => {
    const part = { id: '00000000-0000-4000-8000-0000000000a1', code: 'R-1', name: 'Balata', brandName: null, partNumber: null, unit: 'piece' as const }
    const receipt = {
      id: '00000000-0000-4000-8000-0000000000b1', supplier: { id: supplier.id, name: supplier.name }, supplierInvoice: null, receivedOn: '2026-12-01',
      paymentTerms: 'cash', dueOn: null, invoiceTotal: null, cfdiUuid: null, notes: null,
      lines: [{ id: '00000000-0000-4000-8000-0000000000c1', part, quantity: '1.000', unitCost: '100.0000', amount: '100.00' }],
    } as unknown as Parameters<typeof ReceiptForm>[0]['receipt']
    show(<ReceiptForm receipt={receipt} {...done} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    await waitFor(() => expect(screen.getByLabelText('Proveedor').getAttribute('aria-invalid')).toBe('true'))
    expect(http.put).not.toHaveBeenCalled()
  })

  it('en la nota de crédito abierta desde un proveedor, "Cambiar" lo quita de verdad', async () => {
    show(<CreditNoteForm supplierId={supplier.id} {...done} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar' }))
    expect(await screen.findByPlaceholderText('Nombre, razón social o RFC…')).toBeTruthy()
    expect(screen.queryByText('Refa Norte')).toBeNull()
  })
})

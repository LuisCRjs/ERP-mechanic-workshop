import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CollectDialog, suggestedAmount } from './collect-dialog'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: http,
}))

afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
})

const ORDER = { id: '00000000-0000-4000-8000-000000000999', number: 7, status: 'finished' as const }
const summary = (balance: string) => ({ total: '1160.00', billed: '1160.00', paid: '0.00', refunded: '0.00', balance })

const ACCOUNT = '00000000-0000-4000-8000-000000000001'
const answer = (balance: string, extra: object = {}) => ({ data: { summary: summary(balance), payments: [], wantsInvoice: null, suggestedInvoice: null, noteNumber: null, ...extra } })
/** Lo que ya se sabe de la orden y las cuentas del taller. */
const known = (extra: object = {}, accounts: object[] = []) =>
  http.get.mockImplementation(async (url: string) => (url === '/payments/accounts' ? { data: accounts } : answer('843.20', extra)))
const no = () => fireEvent.click(screen.getByRole('radio', { name: 'No' }))
const register = () => fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))

const renderDialog = (balance: string, kind: 'payment' | 'refund' = 'payment') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectDialog order={ORDER} summary={summary(balance)} kind={kind} onClose={() => {}} />
    </QueryClientProvider>,
  )

describe('suggestedAmount', () => {
  it('propone el saldo al cobrar y lo que está a favor al devolver', () => {
    expect(suggestedAmount('payment', '843.20')).toBe('843.20')
    expect(suggestedAmount('payment', '-10.00')).toBe('')
    expect(suggestedAmount('refund', '-10.00')).toBe('10.00')
  })
})

describe('CollectDialog', () => {
  it('propone el saldo y calcula el cambio en efectivo', async () => {
    renderDialog('843.20')
    expect((screen.getByLabelText(/Importe a/) as HTMLInputElement).value).toBe('843.20')
    fireEvent.change(screen.getByLabelText(/Recibido/), { target: { value: '1000' } })
    expect(screen.getByText('$156.80')).toBeTruthy()
  })

  it('si el cliente entregó menos, no deja registrar el importe completo y ofrece cobrar solo lo recibido', async () => {
    known()
    http.post.mockResolvedValue(answer('793.20'))
    renderDialog('843.20')
    fireEvent.change(screen.getByLabelText(/Recibido/), { target: { value: '50' } })
    expect(screen.getByRole('alert').textContent).toContain('El cliente entregó $50.00, menos que el importe a cobrar ($843.20)')
    const submit = screen.getByRole('button', { name: 'Registrar cobro' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Cobrar solo $50.00' }))
    expect((screen.getByLabelText(/Importe a/) as HTMLInputElement).value).toBe('50.00')
    expect(screen.getByText('$793.20')).toBeTruthy()
    expect(submit.disabled).toBe(false)
    no()
    fireEvent.click(submit)
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ amount: '50.00' })))
  })

  it('envía el cobro sin lo recibido', async () => {
    known()
    http.post.mockResolvedValue(answer('0.00'))
    renderDialog('843.20')
    fireEvent.change(screen.getByLabelText(/Recibido/), { target: { value: '1000' } })
    no()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(`/payments/orders/${ORDER.id}`, expect.objectContaining({ kind: 'payment', method: 'cash', amount: '843.20' })),
    )
    expect(http.post.mock.calls[0]![1]).not.toHaveProperty('received')
  })

  it('lo recibido negativo o inválido bloquea el cobro; un importe negativo no se acepta', async () => {
    renderDialog('77.95')
    const submit = screen.getByRole('button', { name: 'Registrar cobro' }) as HTMLButtonElement
    fireEvent.change(screen.getByLabelText(/Recibido/), { target: { value: '-200' } })
    expect(screen.getByRole('alert').textContent).toContain('no es un importe válido')
    expect(submit.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Recibido/), { target: { value: '' } })
    expect(submit.disabled).toBe(false)

    fireEvent.change(screen.getByLabelText(/Importe a/), { target: { value: '-200' } })
    fireEvent.click(submit)
    expect(await screen.findByText('Importe inválido')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('no cobra sin preguntar si quiere factura', async () => {
    known()
    http.post.mockResolvedValue(answer('0.00'))
    renderDialog('843.20')
    register()
    expect(await screen.findByText('Elige si quiere factura')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Sí' }))
    register()
    await waitFor(() => expect(http.post.mock.calls[0]?.[1]).toMatchObject({ wantsInvoice: true }))
  })

  it('propone lo que ese cliente contestó la última vez', async () => {
    known({ suggestedInvoice: true })
    renderDialog('843.20')
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Sí' }) as HTMLInputElement).checked).toBe(true))
  })

  it('en transferencia pide a qué cuenta cayó, solo entre las que se usan', async () => {
    const other = '00000000-0000-4000-8000-000000000002'
    known({ wantsInvoice: false }, [{ id: ACCOUNT, name: 'Banco del taller', fiscal: true, active: true }, { id: other, name: 'Vieja', fiscal: true, active: false }])
    http.post.mockResolvedValue(answer('0.00'))
    renderDialog('843.20')
    expect(screen.queryByLabelText('¿A qué cuenta cayó?')).toBeNull()
    fireEvent.change(screen.getByLabelText('Forma de pago'), { target: { value: 'transfer' } })
    const account = await screen.findByLabelText('¿A qué cuenta cayó?')
    expect(screen.queryByRole('option', { name: 'Vieja' })).toBeNull()
    fireEvent.change(account, { target: { value: ACCOUNT } })
    register()
    await waitFor(() => expect(http.post.mock.calls[0]?.[1]).toMatchObject({ method: 'transfer', accountId: ACCOUNT, wantsInvoice: false }))
  })

  it('la devolución no pide lo recibido ni pregunta por la factura', () => {
    renderDialog('-300.00', 'refund')
    expect((screen.getByLabelText(/Importe a/) as HTMLInputElement).value).toBe('300.00')
    expect(screen.queryByLabelText(/Recibido/)).toBeNull()
    expect(screen.queryByText('¿Quiere factura?')).toBeNull()
  })
})

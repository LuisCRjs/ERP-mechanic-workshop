import { computeTotals, type Invoice, type OrderDetail, type PaymentComplement, type Role } from '@erp/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InvoicesSection } from './invoices-section'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: http }))
const session = vi.hoisted(() => ({ role: 'cashier' as Role }))
vi.mock('@/features/auth/session', () => ({ useCurrentUser: () => ({ id: 'u1', name: 'Caja', email: 'c@x.com', workshopId: 'w1', role: session.role }) }))

const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const now = new Date()
const customer = {
  id: uid(1), name: 'Ana López', phone: '5511110000', email: null, rfc: null, address: null, notes: null, priceListId: null,
  legalName: null, taxRegime: null, postalCode: null, cfdiUse: null, createdAt: now, updatedAt: now,
}
const workshop = {
  id: uid(8), name: 'Taller', address: null, phone: null, email: null, rfc: 'CACX7605101P8', legalName: null, taxRegime: '612', postalCode: '29000',
  laborRate: '0.00', quoteValidityDays: 15, quoteTerms: null, logoUpdatedAt: null, brandColor: null,
}
const invoice: Invoice = {
  id: uid(5), number: 12, status: 'valid', orderId: uid(9), orderNumber: 7, customerId: uid(1), receiver: { rfc: 'LOPA800101AB1', legalName: 'ANA LÓPEZ' },
  paymentMethod: 'PUE', paymentForm: '01', total: '1160.00', uuid: 'U', test: false, error: null, createdBy: { id: uid(3), name: 'Caja' },
  createdAt: now, stampedAt: now, cancelMotive: null, cancelledAt: null,
}
const makeOrder = (extra: Partial<OrderDetail> = {}): OrderDetail => ({
  id: uid(9), number: 7, status: 'finished', statusBeforeCancel: null, cancelReason: null,
  customerId: uid(1), customer: { id: uid(1), name: 'Ana López', phone: '5511110000' },
  vehicleId: uid(2), vehicle: { id: uid(2), make: 'Nissan', model: 'Versa', year: 2019, plates: null, vin: null, unitNumber: null },
  mileage: 1, fuelLevel: null, reason: null, belongings: [], otherBelongings: null, damageNotes: null,
  receivedBy: { id: uid(3), name: 'Caja' }, diagnosis: null, mechanic: null, takenBy: null, quoteSentAt: null,
  statusChangedAt: now, notes: [], total: '1160.00', balance: '0.00', deliveredAt: null, invoice: null, wantsInvoice: null, saleGroup: null, createdAt: now, updatedAt: now,
  quote: { items: [], discount: { type: 'none' }, totals: computeTotals([], { type: 'none' }) },
  ...extra,
})

function setup(order: OrderDetail, { invoices = [] as Invoice[], complements = [] as PaymentComplement[], ready = true, method = 'cash', amount = '1160.00' } = {}) {
  http.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/draft')) {
      return { data: { items: [{ itemId: uid(6), description: 'Filtro de aceite', total: '500.00', satProductKey: null }, { itemId: uid(7), description: 'Mano de obra', total: '500.00', satProductKey: '78181500' }] } }
    }
    if (url.startsWith('/invoices/orders/')) return { data: { ready, invoices, complements } }
    if (url === '/invoices/sat-products') return { data: [{ key: '40161513', description: 'Filtros de aceite' }] }
    if (url.startsWith('/customers/')) return { data: customer }
    if (url === '/workshop') return { data: workshop }
    if (url.startsWith('/payments/orders/')) {
      const payment = { id: uid(4), orderId: uid(9), orderNumber: 7, customer: { id: uid(1), name: 'Ana López' }, kind: 'payment', method, account: null, amount, paidOn: '2026-12-29', reference: null, notes: null, cancelled: false, cancelReason: null, cancelledAt: null, createdBy: { id: uid(3), name: 'Caja' }, createdAt: now }
      return { data: { summary: { total: '1160.00', billed: '1160.00', paid: '1160.00', refunded: '0.00', balance: '0.00' }, payments: [payment], wantsInvoice: null, suggestedInvoice: null, noteNumber: null } }
    }
    throw new Error(`GET inesperado: ${url}`)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <InvoicesSection order={order} />
    </QueryClientProvider>,
  )
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Facturar $1,160.00' }))

afterEach(() => {
  cleanup()
  for (const fn of Object.values(http)) fn.mockReset()
  session.role = 'cashier'
})

describe('InvoicesSection', () => {
  it('factura con los datos del cliente, la forma en que pagó y la clave elegida del SAT', async () => {
    http.post.mockResolvedValue({ data: invoice })
    setup(makeOrder())
    fireEvent.click(await screen.findByRole('button', { name: 'Facturar' }))
    await screen.findByLabelText('RFC')
    expect((screen.getByLabelText('Nombre o razón social') as HTMLInputElement).value).toBe('ANA LÓPEZ')
    submit()
    expect(await screen.findByText('Elige una de la lista')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()

    type('RFC', 'lopa800101ab1')
    type('Régimen fiscal', '612')
    type('Código postal', '29000')
    fireEvent.click(await screen.findByRole('button', { name: /Filtros de aceite/ }))
    submit()
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(`/invoices/orders/${uid(9)}`, {
        receiver: { rfc: 'LOPA800101AB1', legalName: 'ANA LÓPEZ', taxRegime: '612', postalCode: '29000', cfdiUse: 'G03' },
        paymentMethod: 'PUE',
        paymentForm: '01',
        items: [{ itemId: uid(6), satProductKey: '40161513' }, { itemId: uid(7), satProductKey: '78181500' }],
        showVehicle: true,
      }),
    )
    await waitFor(() => expect(screen.queryByLabelText('RFC')).toBeNull())
  })

  it('sin RFC usa el genérico con el código postal del taller', async () => {
    http.post.mockResolvedValue({ data: invoice })
    setup(makeOrder())
    fireEvent.click(await screen.findByRole('button', { name: 'Facturar' }))
    fireEvent.click(await screen.findByLabelText(/^RFC genérico/))
    expect(screen.queryByLabelText('Régimen fiscal')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: /Filtros de aceite/ }))
    submit()
    await waitFor(() =>
      expect(http.post.mock.calls[0]?.[1]).toMatchObject({ receiver: { rfc: 'XAXX010101000', taxRegime: '616', postalCode: '29000', cfdiUse: 'S01' } }),
    )
  })

  it('se puede facturar sin los datos del vehículo', async () => {
    http.post.mockResolvedValue({ data: invoice })
    setup(makeOrder())
    fireEvent.click(await screen.findByRole('button', { name: 'Facturar' }))
    fireEvent.click(await screen.findByLabelText(/^RFC genérico/))
    fireEvent.click(screen.getByLabelText('Datos del vehículo (Nissan Versa 2019)'))
    fireEvent.click(await screen.findByRole('button', { name: /Filtros de aceite/ }))
    submit()
    await waitFor(() => expect(http.post.mock.calls[0]?.[1]).toMatchObject({ showVehicle: false }))
  })

  it('muestra en su campo lo que rechazó el servidor y no pierde lo escrito', async () => {
    http.post.mockRejectedValue(
      new AxiosError('400', '400', undefined, undefined, {
        data: { error: 'Datos inválidos', fields: { 'receiver.postalCode': ['No es el de la constancia'] } },
        status: 400, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
      }),
    )
    setup(makeOrder())
    fireEvent.click(await screen.findByRole('button', { name: 'Facturar' }))
    await screen.findByLabelText('RFC')
    type('RFC', 'LOPA800101AB1')
    type('Régimen fiscal', '612')
    type('Código postal', '29000')
    fireEvent.click(await screen.findByRole('button', { name: /Filtros de aceite/ }))
    submit()
    expect(await screen.findByText('No es el de la constancia')).toBeTruthy()
    expect((screen.getByLabelText('RFC') as HTMLInputElement).value).toBe('LOPA800101AB1')
  })

  it('si pagó con tarjeta hay que decir de cuál; si debe, se propone que paga después', async () => {
    setup(makeOrder(), { method: 'card' })
    fireEvent.click(await screen.findByRole('button', { name: 'Facturar' }))
    expect(((await screen.findByLabelText('Forma de pago')) as HTMLSelectElement).value).toBe('')
    cleanup()
    setup(makeOrder({ balance: '1160.00' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Facturar' }))
    expect(((await screen.findByLabelText('Método de pago')) as HTMLSelectElement).value).toBe('PPD')
    expect((screen.getByLabelText('Forma de pago') as HTMLInputElement).value).toBe('99 Por definir')
  })

  it('no ofrece facturar antes de terminar ni sin conexión', async () => {
    setup(makeOrder({ status: 'approved' }))
    expect(await screen.findByText('Se puede facturar cuando la orden esté terminada.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Facturar' })).toBeNull()
    cleanup()
    setup(makeOrder(), { ready: false })
    expect(await screen.findByText(/falta conectar Facturapi/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Facturar' })).toBeNull()
  })

  it('solo el Administrador cancela, y dice por qué', async () => {
    const order = makeOrder({ invoice: { id: invoice.id, number: 12, status: 'valid' } })
    setup(order, { invoices: [invoice] })
    expect(await screen.findByText('FAC-000012')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Cancelar factura' })).toBeNull()
    cleanup()
    session.role = 'admin'
    http.post.mockResolvedValue({ data: { ...invoice, status: 'cancelled', cancelMotive: '02' } })
    setup(order, { invoices: [invoice] })
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar factura' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar factura' }))
    expect(screen.getByRole('alert').textContent).toBe('Elige el motivo')
    fireEvent.click(screen.getByLabelText('Tiene un error'))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar factura' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/invoices/${invoice.id}/cancel`, { motive: '02' }))
  })

  it('la manda al correo del cliente y muestra si no se pudo', async () => {
    http.post.mockRejectedValueOnce(
      new AxiosError('502', '502', undefined, undefined, { data: { error: 'No se pudo mandar el correo.' }, status: 502, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }),
    )
    setup(makeOrder({ invoice: { id: invoice.id, number: 12, status: 'valid' } }), { invoices: [invoice] })
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar por correo' }))
    fireEvent.change(await screen.findByLabelText('Correo del cliente'), { target: { value: 'ana@correo.mx' } })
    expect(screen.getByText('Se guarda en el cliente para la próxima.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText('No se pudo mandar el correo.')).toBeTruthy()
    http.post.mockResolvedValue({ data: '' })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(screen.queryByLabelText('Correo del cliente')).toBeNull())
    expect(http.post).toHaveBeenLastCalledWith(`/invoices/${invoice.id}/email`, { to: 'ana@correo.mx' })
  })

  const ppd: Invoice = { ...invoice, paymentMethod: 'PPD', paymentForm: '99' }
  const complement: PaymentComplement = {
    id: uid(6), number: 3, status: 'valid', invoiceId: ppd.id, invoiceNumber: 12, orderId: uid(9), orderNumber: 7, paymentId: uid(4), receiver: ppd.receiver,
    paidOn: '2026-12-29', paymentForm: '03', amount: '500.00', installment: 1, previousBalance: '1160.00', uuid: 'U2', test: false, error: null,
    createdBy: { id: uid(3), name: 'Caja' }, createdAt: now, stampedAt: now, cancelMotive: null, cancelledAt: null,
  }
  const billed = makeOrder({ balance: '660.00', invoice: { id: invoice.id, number: 12, status: 'valid' } })

  it('hace el complemento del pago que falta, diciendo cuánto queda', async () => {
    http.post.mockResolvedValue({ data: complement })
    setup(billed, { invoices: [ppd], method: 'transfer', amount: '500.00' })
    expect(await screen.findByText(/Falta su complemento: hazlo a más tardar el/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hacer complemento' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('$660.00')).toBeTruthy()
    expect(dialog.getByText('03 Transferencia electrónica de fondos')).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Hacer complemento' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/invoices/complements/payments/${uid(4)}`, { paymentForm: null }))
  })

  it('de una tarjeta de antes pregunta si fue de crédito o débito', async () => {
    http.post.mockResolvedValue({ data: complement })
    setup(billed, { invoices: [ppd], method: 'card', amount: '500.00' })
    fireEvent.click(await screen.findByRole('button', { name: 'Hacer complemento' }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.click(dialog.getByRole('button', { name: 'Hacer complemento' }))
    expect(dialog.getByRole('alert').textContent).toBe('Elige la forma de pago')
    type('Forma de pago', '28')
    fireEvent.click(dialog.getByRole('button', { name: 'Hacer complemento' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/invoices/complements/payments/${uid(4)}`, { paymentForm: '28' }))
  })

  it('el complemento hecho se descarga y solo el Administrador lo cancela', async () => {
    setup(billed, { invoices: [ppd], complements: [complement], method: 'transfer', amount: '500.00' })
    expect((await screen.findByRole('link', { name: 'Ver PDF de CP-000003' })).getAttribute('href')).toBe(`/api/invoices/complements/${complement.id}/pdf`)
    expect(screen.getByText(/faltan \$660\.00/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Hacer complemento' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cancelar CP-000003' })).toBeNull()
    cleanup()
    session.role = 'admin'
    http.post.mockResolvedValue({ data: { ...complement, status: 'cancelled', cancelMotive: '02' } })
    setup(billed, { invoices: [ppd], complements: [complement], method: 'transfer', amount: '500.00' })
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar CP-000003' }))
    fireEvent.click(screen.getByLabelText('Tiene un error'))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar complemento' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/invoices/complements/${complement.id}/cancel`, { motive: '02' }))
  })

  it('una en proceso se puede revisar', async () => {
    http.post.mockResolvedValue({ data: invoice })
    setup(makeOrder({ invoice: { id: invoice.id, number: 12, status: 'pending' } }), { invoices: [{ ...invoice, status: 'pending', uuid: null, stampedAt: null }] })
    fireEvent.click(await screen.findByRole('button', { name: 'Revisar' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/invoices/${invoice.id}/refresh`))
    expect(screen.queryByRole('link', { name: 'Ver PDF' })).toBeNull()
  })
})

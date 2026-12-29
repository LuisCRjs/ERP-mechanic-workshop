import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDb } from '@erp/db'
import { prepareTestDatabase } from '@erp/db/testing'
import { DEFAULT_WORKSHOP_ID } from '@erp/shared'
import { serve } from '@hono/node-server'
import { createApp } from '../src/app.ts'
import { mexicoDay } from '../src/lib/dates.ts'
import { createFileMailer } from '../src/lib/mail.ts'
import { createDiskStorage } from '../src/modules/orders/photo-storage.ts'
import { createAuth } from '../src/modules/users/auth.ts'
import { createFakeInvoicing } from '../test/fake-invoicing.ts'

/*
 * Experimento de cobros y facturas (`pnpm experiment`, http://localhost:5273).
 * Usa su propia base (`erp_experiment`), que se vuelve a crear en cada arranque
 * con una orden de ejemplo por caso, y un Facturapi simulado: no usa la clave de
 * `.env` ni toca la base de desarrollo.
 */

const PORT = 3100
const ORIGIN = 'http://localhost:5273'
const USERS = [
  { role: 'admin', name: 'Admin de prueba', email: 'admin@experimento.mx' },
  { role: 'reception', name: 'Recepción de prueba', email: 'recepcion@experimento.mx' },
  { role: 'cashier', name: 'Caja de prueba', email: 'caja@experimento.mx' },
] as const
const PASSWORD = 'experimento'

const url = new URL(process.env.DATABASE_URL ?? 'postgres://erp:erp@localhost:5432/erp')
url.pathname = '/erp_experiment'
await prepareTestDatabase(url.toString())

const { db, client } = createDb(url.toString())
const auth = createAuth({ db, secret: 'solo-para-el-experimento-de-cobros', baseURL: ORIGIN })
const photos = createDiskStorage(mkdtempSync(join(tmpdir(), 'erp-experiment-')))
// Los correos no salen: se guardan aquí para verlos.
const mailDir = mkdtempSync(join(tmpdir(), 'erp-experiment-mail-'))
const { app, users } = createApp({ db, auth, version: 'experimento', invoicing: createFakeInvoicing().provider, photos, mailer: createFileMailer(mailDir, 'facturas@taller.example') })
await users.ensureInitialAdmin(DEFAULT_WORKSHOP_ID, { ...USERS[0], password: PASSWORD })

const signIn = await app.request('/api/auth/sign-in/email', {
  method: 'POST',
  headers: { origin: ORIGIN, 'content-type': 'application/json' },
  body: JSON.stringify({ email: USERS[0].email, password: PASSWORD }),
})
const cookie = signIn.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')

async function call<T = { id: string }>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`)
  return (text ? JSON.parse(text) : undefined) as T
}

for (const u of USERS.slice(1)) await call('POST', '/users', { ...u, password: PASSWORD })
const workshop = await call<object>('GET', '/workshop')
await call('PUT', '/workshop', { ...workshop, name: 'Taller de ejemplo', rfc: 'CACX7605101P8', legalName: 'Taller de ejemplo', taxRegime: '612', postalCode: '29000' })
const fiscal = await call('POST', '/payments/accounts', { name: 'Banco del taller', fiscal: true, active: true })
const personal = await call('POST', '/payments/accounts', { name: 'Cuenta personal', fiscal: false, active: true })

const today = mexicoDay(new Date())
let plates = 100

type Payment = { method: string; amount: string; wantsInvoice: boolean; accountId?: string }
const pay = <T>(orderId: string, p: Payment) =>
  call<T>('POST', `/payments/orders/${orderId}`, { kind: 'payment', paidOn: today, reference: null, notes: null, ...p })

/** Orden terminada de $1,160.00 (o sin terminar) de un cliente nuevo. */
async function order(name: string, { to = 'finished' as string | null, invoicing = {} as object, vehicleId = null as string | null } = {}) {
  if (!vehicleId) {
    const customer = await call('POST', '/customers', { name, phone: '9615550100', email: null, rfc: null, address: null, notes: null, ...invoicing })
    vehicleId = (
      await call('POST', '/vehicles', { customerId: customer.id, plates: `DEM${plates++}A`, vin: null, make: 'Nissan', model: 'Versa', year: 2020, color: 'Blanco', engine: '1.6L', notes: null })
    ).id
  }
  const { id } = await call('POST', '/orders', { vehicle: { mode: 'existing', id: vehicleId }, mileage: 48200, fuelLevel: 'half', reason: 'Afinación', belongings: [], otherBelongings: null, damageNotes: null })
  await call('POST', `/orders/${id}/items`, { kind: 'labor', laborMode: 'fixed', partId: null, serviceId: null, description: 'Afinación mayor', quantity: '1', unitPrice: '1000', discountPercent: '0' })
  if (to) await call('POST', `/orders/${id}/status`, { from: 'reception', to, reason: to === 'delivered' ? 'Cliente de confianza' : null })
  return { id, vehicleId }
}

// Por recorrer: una orden por caso.
const COMPANY = { rfc: 'URE180429TM6', legalName: 'EMPRESA EJEMPLO', taxRegime: '601', postalCode: '04310', cfdiUse: 'G03' }
const before = await order('Empresa Ejemplo (pide factura)', { invoicing: COMPANY })
await pay(before.id, { method: 'transfer', amount: '1160', wantsInvoice: true, accountId: fiscal.id })
await order('', { vehicleId: before.vehicleId })
await order('Teresa Terminal (paga con tarjeta)')
await order('Efraín Efectivo (paga en efectivo)')
const mixed = await order('Mario Mixto (ya dio una parte con tarjeta)')
await pay(mixed.id, { method: 'debit_card', amount: '500', wantsInvoice: false })
await order('Carmen Crédito (se la llevó a crédito)', { to: 'delivered' })
const advance = await order('Ana Anticipo (dejó anticipo, en proceso)', { to: 'in_progress' })
await pay(advance.id, { method: 'cash', amount: '400', wantsInvoice: false })
// Paga en partes con factura: un pago con complemento y otro al que le falta.
const fleet = await order('Flotilla Ejemplo (paga después, con factura)', { to: 'delivered', invoicing: COMPANY })
await call('POST', `/invoices/orders/${fleet.id}`, { receiver: COMPANY, paymentMethod: 'PPD', paymentForm: '99', items: [] })
const part = await pay<{ payments: { id: string }[] }>(fleet.id, { method: 'transfer', amount: '500', wantsInvoice: true, accountId: fiscal.id })
await call('POST', `/invoices/complements/payments/${part.payments[0]!.id}`, {})
await pay(fleet.id, { method: 'transfer', amount: '300', wantsInvoice: true, accountId: fiscal.id })
// Ya cobradas, para que las listas no empiecen vacías.
const other = await order('Tomás Transferencia (a la cuenta personal)')
await pay(other.id, { method: 'transfer', amount: '1160', wantsInvoice: false, accountId: personal.id })
const card = await order('Pilar Público (pagó con tarjeta)')
await pay(card.id, { method: 'credit_card', amount: '1160', wantsInvoice: false })

const server = serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, () => {
  console.log(`\nExperimento listo: ${ORIGIN}\n  Entra con ${USERS.map((u) => u.email).join(', ')}\n  Contraseña: ${PASSWORD}\n  Los correos no se mandan, se guardan en ${mailDir}\n`)
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close()
    void client.end({ timeout: 5 }).then(() => process.exit(0))
  })
}

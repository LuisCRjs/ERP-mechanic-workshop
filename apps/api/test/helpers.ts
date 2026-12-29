import { createDb } from '@erp/db'
import { DEFAULT_WORKSHOP_ID } from '@erp/shared'
import { createApp } from '../src/app.ts'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Mailer } from '../src/lib/mail.ts'
import { createDiskStorage } from '../src/modules/orders/photo-storage.ts'
import type { AiClient } from '../src/modules/ai/client.ts'
import type { InvoicingProvider } from '../src/modules/invoices/provider.ts'
import { createAuth } from '../src/modules/users/auth.ts'

export const ORIGIN = 'http://localhost:5173'
export const ADMIN = { email: 'admin@prueba.com', password: 'admin-secreto-1', name: 'Admin Prueba' }

/** App completa contra la base de pruebas, con el admin inicial creado. */
export async function createTestEnv({ ai = null, invoicing = null, mailer = null }: { ai?: AiClient | null; invoicing?: InvoicingProvider | null; mailer?: Mailer | null } = {}) {
  const { db, client } = createDb(process.env.DATABASE_URL_TEST!, { max: 3 })
  const auth = createAuth({ db, secret: 'x'.repeat(32), baseURL: ORIGIN })
  const { app, users, inventory } = createApp({ db, auth, version: 'test', ai, invoicing, mailer, photos: createDiskStorage(mkdtempSync(join(tmpdir(), 'erp-photos-'))) })
  await users.ensureInitialAdmin(DEFAULT_WORKSHOP_ID, ADMIN)

  async function request(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
    const headers = new Headers({ origin: ORIGIN })
    if (init.body !== undefined) headers.set('content-type', 'application/json')
    if (init.cookie) headers.set('cookie', init.cookie)
    return app.request(path, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  }

  /** Inicia sesión y devuelve la cookie de sesión (o lanza con el código de error). */
  async function login(email: string, password: string) {
    const res = await request('/api/auth/sign-in/email', { method: 'POST', body: { email, password } })
    if (!res.ok) {
      const body = (await res.json()) as { code?: string }
      throw Object.assign(new Error(`login ${res.status}`), { status: res.status, code: body.code })
    }
    return res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ')
  }

  /** Da de alta una refacción mínima en el catálogo y devuelve su id. */
  async function createPart(cookie: string, data: Record<string, unknown> = {}) {
    const res = await request('/api/inventory/parts', { method: 'POST', cookie, body: partInput(data) })
    const body = (await res.json()) as { id: string }
    if (res.status !== 201) throw new Error(`createPart ${res.status}: ${JSON.stringify(body)}`)
    return body.id
  }

  return { app, db, inventory, request, login, createPart, close: () => client.end() }
}

/** Datos de alta de una refacción; los campos se pueden reemplazar. */
export const partInput = (data: Record<string, unknown> = {}) => ({
  code: null,
  name: 'Refacción de prueba',
  brandId: null,
  partNumber: null,
  barcode: null,
  origin: null,
  categoryId: null,
  unit: 'piece',
  shelfLocation: null,
  minStock: null,
  satProductKey: null,
  satUnitKey: null,
  lastCost: '0',
  notes: null,
  references: [],
  prices: [],
  initialStock: null,
  ...data,
})

/** Datos de alta de un proveedor; los campos se pueden reemplazar. */
export const supplierInput = (data: Record<string, unknown> = {}) => ({
  name: 'Proveedor de prueba',
  legalName: null,
  rfc: null,
  phone: null,
  email: null,
  contactName: null,
  creditDays: '0',
  notes: null,
  active: true,
  ...data,
})

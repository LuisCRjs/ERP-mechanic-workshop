import { createDb } from '@erp/db'
import { TALLER_DEFAULT_ID } from '@erp/shared'
import { createApp } from '../src/app.ts'
import { createAuth } from '../src/modules/usuarios/auth.ts'

export const ORIGEN = 'http://localhost:5173'
export const ADMIN = { email: 'admin@prueba.com', password: 'admin-secreto-1', name: 'Admin Prueba' }

/** App completa contra la base de pruebas, con el admin inicial creado. */
export async function crearEntorno() {
  const { db, client } = createDb(process.env.DATABASE_URL_TEST!, { max: 3 })
  const auth = createAuth({ db, secret: 'x'.repeat(32), baseURL: ORIGEN })
  const { app, usuarios } = createApp({ db, auth, version: 'test' })
  await usuarios.asegurarAdminInicial(TALLER_DEFAULT_ID, ADMIN)

  async function pedir(ruta: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
    const headers = new Headers({ origin: ORIGEN })
    if (init.body !== undefined) headers.set('content-type', 'application/json')
    if (init.cookie) headers.set('cookie', init.cookie)
    return app.request(ruta, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  }

  /** Inicia sesión y devuelve la cookie de sesión (o lanza con el código de error). */
  async function login(email: string, password: string) {
    const res = await pedir('/api/auth/sign-in/email', { method: 'POST', body: { email, password } })
    if (!res.ok) {
      const body = (await res.json()) as { code?: string }
      throw Object.assign(new Error(`login ${res.status}`), { status: res.status, code: body.code })
    }
    return res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ')
  }

  return { app, db, pedir, login, cerrar: () => client.end() }
}

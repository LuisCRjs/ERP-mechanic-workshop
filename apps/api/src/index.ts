import { createDb } from '@erp/db'
import { TALLER_DEFAULT_ID } from '@erp/shared'
import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { loadEnv } from './env.ts'
import { createAuth } from './modules/usuarios/auth.ts'

const env = loadEnv()
const { db, client } = createDb(env.DATABASE_URL)
const auth = createAuth({
  db,
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: env.TRUSTED_ORIGINS,
  production: env.NODE_ENV === 'production',
})

const { app, usuarios } = createApp({ db, auth, version: env.APP_VERSION, logRequests: env.NODE_ENV !== 'test' })

if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
  const creado = await usuarios.asegurarAdminInicial(TALLER_DEFAULT_ID, {
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
    name: env.ADMIN_NAME,
  })
  if (creado) console.log(`Administrador inicial creado: ${env.ADMIN_EMAIL}`)
}

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`API escuchando en http://localhost:${info.port}/api`)
})

async function shutdown(signal: string) {
  console.log(`${signal} recibido, cerrando…`)
  server.close()
  await client.end({ timeout: 5 })
  process.exit(0)
}
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))

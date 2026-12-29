import { fileURLToPath } from 'node:url'
import { createDb } from '@erp/db'
import { DEFAULT_WORKSHOP_ID } from '@erp/shared'
import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { loadEnv } from './env.ts'
import { createSmtpMailer } from './lib/mail.ts'
import { createAnthropicClient, DEFAULT_AI_MODEL } from './modules/ai/anthropic.ts'
import { createGeminiClient, DEFAULT_GEMINI_MODEL } from './modules/ai/gemini.ts'
import { createReplayClient } from './modules/ai/replay.ts'
import { createFacturapiClient } from './modules/invoices/facturapi.ts'
import { createDiskStorage, createS3Storage } from './modules/orders/photo-storage.ts'
import { createAuth } from './modules/users/auth.ts'

const env = loadEnv()
const { db, client } = createDb(env.DATABASE_URL)
const auth = createAuth({
  db,
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: env.TRUSTED_ORIGINS,
  production: env.NODE_ENV === 'production',
})

const provider = env.AI_PROVIDER ?? (env.ANTHROPIC_API_KEY ? 'anthropic' : env.GEMINI_API_KEY ? 'gemini' : null)
const [ai, aiLabel] =
  provider === 'anthropic' && env.ANTHROPIC_API_KEY
    ? [createAnthropicClient({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_MODEL }), `Anthropic (${env.AI_MODEL ?? DEFAULT_AI_MODEL})`]
    : provider === 'gemini' && env.GEMINI_API_KEY
      ? [createGeminiClient({ apiKey: env.GEMINI_API_KEY, model: env.AI_MODEL }), `Gemini (${env.AI_MODEL ?? DEFAULT_GEMINI_MODEL})`]
      : env.AI_REPLAY_DIR
        ? [createReplayClient(env.AI_REPLAY_DIR), `respuestas grabadas (${env.AI_REPLAY_DIR})`]
        : [null, 'sin configurar']
console.log(`IA: ${aiLabel}`)

// En producción no se guardan en el contenedor: se perderían al desplegar.
const photosDir = env.PHOTOS_DIR ?? (env.NODE_ENV === 'production' ? null : fileURLToPath(new URL('../../../.data/photos', import.meta.url)))
const [photos, photosLabel] = env.PHOTOS_BUCKET
  ? [createS3Storage(env.PHOTOS_BUCKET, { region: env.AWS_REGION }), `S3 (${env.PHOTOS_BUCKET})`]
  : photosDir
    ? [createDiskStorage(photosDir), photosDir]
    : [null, 'sin configurar']
console.log(`Fotos: ${photosLabel}`)

const invoicing = env.FACTURAPI_KEY ? createFacturapiClient({ apiKey: env.FACTURAPI_KEY }) : null
console.log(`Facturas: ${invoicing ? 'Facturapi' : 'sin conectar'}`)

const mailer = env.SMTP_URL && env.MAIL_FROM ? createSmtpMailer({ url: env.SMTP_URL, from: env.MAIL_FROM }) : null
console.log(`Correo: ${mailer ? env.MAIL_FROM : 'sin configurar'}`)

const { app, users } = createApp({ db, auth, version: env.APP_VERSION, logRequests: env.NODE_ENV !== 'test', ai, photos, invoicing, mailer })

if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
  const created = await users.ensureInitialAdmin(DEFAULT_WORKSHOP_ID, {
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
    name: env.ADMIN_NAME,
  })
  if (created) console.log(`Administrador inicial creado: ${env.ADMIN_EMAIL}`)
}

// Fuera de producción solo atiende a esta computadora; en el contenedor, a Caddy.
const hostname = env.NODE_ENV === 'production' ? undefined : '127.0.0.1'
const server = serve({ fetch: app.fetch, port: env.PORT, hostname }, (info) => {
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

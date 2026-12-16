import { createDb } from '@erp/db'
import { DEFAULT_WORKSHOP_ID } from '@erp/shared'
import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { loadEnv } from './env.ts'
import { createAnthropicClient } from './modules/ai/anthropic.ts'
import { createReplayClient } from './modules/ai/replay.ts'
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

const ai = env.ANTHROPIC_API_KEY
  ? createAnthropicClient({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_MODEL })
  : env.AI_REPLAY_DIR
    ? createReplayClient(env.AI_REPLAY_DIR)
    : null
console.log(ai ? `IA: ${env.ANTHROPIC_API_KEY ? 'Anthropic' : `respuestas grabadas (${env.AI_REPLAY_DIR})`}` : 'IA: sin configurar')

const { app, users } = createApp({ db, auth, version: env.APP_VERSION, logRequests: env.NODE_ENV !== 'test', ai })

if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
  const created = await users.ensureInitialAdmin(DEFAULT_WORKSHOP_ID, {
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
    name: env.ADMIN_NAME,
  })
  if (created) console.log(`Administrador inicial creado: ${env.ADMIN_EMAIL}`)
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

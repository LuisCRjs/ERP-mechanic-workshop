import { createDb, sql } from '@erp/db'
import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { loadEnv } from './env.ts'

const env = loadEnv()
const { db, client } = createDb(env.DATABASE_URL)

const app = createApp({
  logRequests: env.NODE_ENV !== 'test',
  health: {
    version: env.APP_VERSION,
    pingDb: async () => {
      await db.execute(sql`select 1`)
    },
  },
})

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

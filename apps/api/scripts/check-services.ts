import { randomUUID } from 'node:crypto'
import { loadEnv } from '../src/env.ts'
import { createSmtpMailer } from '../src/lib/mail.ts'
import { createS3Storage } from '../src/modules/orders/photo-storage.ts'

/*
 * Revisa que S3 y el correo estén bien configurados.
 *   En la computadora: pnpm check:services [correo]
 *   En el servidor:    docker compose -f docker-compose.prod.yml exec api node dist/check-services.js [correo]
 * Con un correo, además le manda uno de prueba.
 */

const env = loadEnv()
const to = process.argv.slice(2).find((a) => a !== '--')
let failed = false

async function check(name: string, configured: boolean, run: () => Promise<string>) {
  if (!configured) return console.log(`–  ${name}: sin configurar`)
  try {
    console.log(`✓  ${name}: ${await run()}`)
  } catch (err) {
    failed = true
    console.log(`✗  ${name}: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`)
  }
}

await check('Fotos (S3)', !!env.PHOTOS_BUCKET, async () => {
  const storage = createS3Storage(env.PHOTOS_BUCKET!, { region: env.AWS_REGION })
  const key = `check/${randomUUID()}.txt`
  await storage.put(key, Buffer.from('prueba'), 'text/plain')
  try {
    if ((await storage.get(key)).toString() !== 'prueba') throw new Error('Lo que se leyó no es lo que se guardó')
  } finally {
    await storage.remove(key)
  }
  return `guarda, lee y borra en ${env.PHOTOS_BUCKET}`
})

await check('Correo', !!env.SMTP_URL && !!env.MAIL_FROM, async () => {
  const mailer = createSmtpMailer({ url: env.SMTP_URL!, from: env.MAIL_FROM! })
  await mailer.verify()
  if (!to) return `entra como ${env.MAIL_FROM}; para mandar uno de prueba: pnpm check:services tu@correo.com`
  await mailer.send({ fromName: 'Prueba del taller', replyTo: null, to, subject: 'Prueba de correo', text: 'Si te llegó, el correo del taller ya funciona.', attachments: [] })
  return `mandado a ${to}`
})

process.exit(failed ? 1 : 0)

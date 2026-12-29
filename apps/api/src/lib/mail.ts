import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import nodemailer from 'nodemailer'

export type Mail = {
  /** Con qué nombre le llega al cliente; la dirección es siempre la configurada. */
  fromName: string
  /** A dónde contesta el cliente. */
  replyTo: string | null
  to: string
  subject: string
  text: string
  attachments: { filename: string; content: Buffer | string; contentType: string }[]
}
export type Mailer = { send: (mail: Mail) => Promise<void> }

const toMessage = (from: string, { fromName, replyTo, ...mail }: Mail) => ({ ...mail, from: { name: fromName, address: from }, ...(replyTo ? { replyTo } : {}) })

/** Correo por SMTP: Amazon SES, Gmail o cualquier otro. */
export function createSmtpMailer({ url, from }: { url: string; from: string }): Mailer & { verify: () => Promise<void> } {
  const { hostname } = new URL(url)
  const transport = nodemailer.createTransport({
    url,
    // Las facturas y la contraseña no viajan sin cifrar, salvo a esta misma computadora.
    requireTLS: hostname !== 'localhost' && hostname !== '127.0.0.1',
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  })
  return {
    async send(mail) {
      await transport.sendMail(toMessage(from, mail))
    },
    /** Entra con la contraseña, sin mandar nada. */
    async verify() {
      await transport.verify()
    },
  }
}

/** Guarda los correos en una carpeta en lugar de mandarlos: solo para el experimento. */
export function createFileMailer(dir: string, from: string): Mailer {
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true })
  return {
    async send(mail) {
      const { message } = await transport.sendMail(toMessage(from, mail))
      const path = join(dir, `${randomUUID()}.eml`)
      await mkdir(dir, { recursive: true })
      await writeFile(path, message as Buffer)
      console.log(`Correo para ${mail.to} (no se mandó): ${path}`)
    },
  }
}

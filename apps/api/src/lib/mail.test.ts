import { createServer, type Server } from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, it } from 'vitest'
import { createSmtpMailer } from './mail.ts'

let server: Server | null = null
afterEach(() => void server?.close())

/** Servidor SMTP mínimo: guarda lo que le llega. `reject`: no acepta a ese destinatario. */
async function smtp(reject = false) {
  const received = { from: '', to: '', data: '' }
  server = createServer((socket) => {
    let inData = false
    let buffer = ''
    socket.write('220 prueba\r\n')
    socket.on('data', (chunk) => {
      buffer += chunk.toString()
      if (inData) {
        if (!buffer.includes('\r\n.\r\n')) return
        received.data = buffer
        buffer = ''
        inData = false
        return socket.write('250 ok\r\n')
      }
      for (let i = buffer.indexOf('\r\n'); i >= 0; i = buffer.indexOf('\r\n')) {
        const line = buffer.slice(0, i)
        buffer = buffer.slice(i + 2)
        if (/^MAIL FROM/i.test(line)) received.from = line
        if (/^RCPT TO/i.test(line)) received.to = line
        if (/^DATA/i.test(line)) inData = true
        socket.write(inData ? '354 va\r\n' : reject && /^RCPT/i.test(line) ? '550 no existe\r\n' : '250 ok\r\n')
      }
    })
    socket.on('error', () => {})
  })
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done))
  return { received, url: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}` }
}
const mail = {
  fromName: 'Taller Ñandú',
  replyTo: 'taller@ejemplo.mx',
  to: 'cliente@ejemplo.mx',
  subject: 'Factura FAC-000012',
  text: 'Hola',
  attachments: [{ filename: 'factura.xml', content: '<cfdi/>', contentType: 'application/xml' }],
}

it('manda el correo con sus archivos, a nombre del taller', async () => {
  const { received, url } = await smtp()
  await createSmtpMailer({ url, from: 'facturas@taller.mx' }).send(mail)
  expect(received.from).toContain('<facturas@taller.mx>')
  expect(received.to).toContain('<cliente@ejemplo.mx>')
  expect(received.data).toContain('Reply-To: taller@ejemplo.mx')
  expect(received.data).toMatch(/filename=factura\.xml/)
  expect(received.data).toContain(Buffer.from('<cfdi/>').toString('base64'))
})

it('avisa si el servidor no lo aceptó', async () => {
  const { url } = await smtp(true)
  await expect(createSmtpMailer({ url, from: 'facturas@taller.mx' }).send(mail)).rejects.toThrow(/550/)
})

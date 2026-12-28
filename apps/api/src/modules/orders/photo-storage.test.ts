import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createS3Storage } from './photo-storage.ts'

/** S3 mínimo en memoria: comprueba las peticiones que hace el cliente real. */
const files = new Map<string, Buffer>()
const server = createServer((req, res) => {
  const chunks: Buffer[] = []
  req.on('data', (c: Buffer) => chunks.push(c))
  req.on('end', () => {
    const key = req.url!.split('?')[0]!
    if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')) return void res.writeHead(403).end()
    if (req.method === 'PUT') files.set(key, Buffer.concat(chunks))
    if (req.method === 'DELETE') files.delete(key)
    if (req.method === 'GET') return void (files.has(key) ? res.end(files.get(key)) : res.writeHead(404).end())
    res.end()
  })
})
beforeAll(() => new Promise<void>((done) => server.listen(0, '127.0.0.1', done)))
afterAll(() => new Promise<void>((done) => void server.close(() => done())))

it('guarda, lee y borra en S3', async () => {
  const s3 = createS3Storage('fotos', {
    region: 'us-east-1',
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    forcePathStyle: true,
    credentials: { accessKeyId: 'prueba', secretAccessKey: 'prueba' },
    maxAttempts: 1,
  })
  const data = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3])
  await s3.put('taller/orders/1/a.jpg', data, 'image/jpeg')
  expect(files.get('/fotos/taller/orders/1/a.jpg')).toEqual(data)
  expect(await s3.get('taller/orders/1/a.jpg')).toEqual(data)
  await s3.remove('taller/orders/1/a.jpg')
  await expect(s3.get('taller/orders/1/a.jpg')).rejects.toThrow()
})

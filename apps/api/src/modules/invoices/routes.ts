import {
  cancelInvoiceSchema,
  CSD_FILE_MAX_BYTES,
  complementInputSchema,
  emailDocumentSchema,
  formatComplementNumber,
  formatInvoiceNumber,
  invoiceInputSchema,
  monthSchema,
  searchInvoicesSchema,
  searchSatProductsSchema,
} from '@erp/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { pdfResponse } from '../../lib/pdf/response.ts'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission } from '../../middleware/auth.ts'
import type { CertificateService } from './certificate.ts'
import type { ComplementsService } from './complements.ts'
import type { InvoicesService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })
const paymentParam = z.object({ paymentId: z.uuid('Id inválido') })
const fileOf = async (v: unknown) => (v instanceof File ? Buffer.from(await v.arrayBuffer()) : Buffer.alloc(0))
const orderParam = z.object({ orderId: z.uuid('Id inválido') })

/** Mostrador (admin, recepción, caja) factura y descarga; cancelar ante el SAT: solo admin. */
export function invoicesRoutes(service: InvoicesService, complements: ComplementsService, certificate: CertificateService) {
  const xmlResponse = (xml: string, name: string) =>
    new Response(xml, {
      headers: {
        'content-type': 'application/xml; charset=utf-8',
        'content-disposition': `attachment; filename="${name}.xml"`,
        'cache-control': 'no-store',
      },
    })
  return new Hono<AuthedEnv>()
    .use(requirePermission('invoices.issue'))
    .get('/', validate('query', searchInvoicesSchema), async (c) => c.json(await service.search(c.var.user, c.req.valid('query'))))
    .get('/sat-products', validate('query', searchSatProductsSchema), async (c) =>
      c.json(await service.searchProducts(c.req.valid('query').q)),
    )
    // Certificado de sello digital del taller: solo el Administrador.
    .get('/certificate', requirePermission('workshop.manage'), async (c) => c.json(await certificate.status()))
    .put(
      '/certificate',
      requirePermission('workshop.manage'),
      bodyLimit({ maxSize: CSD_FILE_MAX_BYTES * 4, onError: (c) => c.json({ error: 'Esos archivos no son del SAT: pesan demasiado' }, 413) }),
      async (c) => {
        const { cer, key, password } = await c.req.parseBody()
        return c.json(await certificate.upload(c.var.user, { cer: await fileOf(cer), key: await fileOf(key), password: typeof password === 'string' ? password : '' }))
      },
    )
    .get('/orders/:orderId', validate('param', orderParam), async (c) =>
      c.json(await service.forOrder(c.var.user, c.req.valid('param').orderId)),
    )
    .get('/orders/:orderId/draft', validate('param', orderParam), async (c) =>
      c.json(await service.draft(c.var.user, c.req.valid('param').orderId)),
    )
    .post('/orders/:orderId', validate('param', orderParam), validate('json', invoiceInputSchema), async (c) =>
      c.json(await service.issue(c.var.user, c.req.valid('param').orderId, c.req.valid('json')), 201),
    )
    // Complementos de pago
    .get('/complements', validate('query', z.object({ month: monthSchema })), async (c) =>
      c.json(await complements.list(c.var.user, c.req.valid('query').month)),
    )
    .post('/complements/payments/:paymentId', validate('param', paymentParam), validate('json', complementInputSchema), async (c) =>
      c.json(await complements.issue(c.var.user, c.req.valid('param').paymentId, c.req.valid('json')), 201),
    )
    .post('/complements/:id/refresh', validate('param', idParam), async (c) =>
      c.json(await complements.refresh(c.var.user, c.req.valid('param').id)),
    )
    .post('/complements/:id/cancel', requirePermission('invoices.cancel'), validate('param', idParam), validate('json', cancelInvoiceSchema), async (c) =>
      c.json(await complements.cancel(c.var.user, c.req.valid('param').id, c.req.valid('json').motive)),
    )
    .post('/complements/:id/email', validate('param', idParam), validate('json', emailDocumentSchema), async (c) => {
      await complements.email(c.var.user, c.req.valid('param').id, c.req.valid('json').to)
      return c.body(null, 204)
    })
    .get('/complements/:id/pdf', validate('param', idParam), async (c) => {
      const { number, pdf } = await complements.pdf(c.var.user, c.req.valid('param').id)
      return pdfResponse(pdf, `complemento-${formatComplementNumber(number)}`)
    })
    .get('/complements/:id/xml', validate('param', idParam), async (c) => {
      const { number, xml } = await complements.xml(c.var.user, c.req.valid('param').id)
      return xmlResponse(xml, `complemento-${formatComplementNumber(number)}`)
    })
    /** Vuelve a preguntar por una que quedó en proceso o con la cancelación en espera. */
    .post('/:id/refresh', validate('param', idParam), async (c) => c.json(await service.refresh(c.var.user, c.req.valid('param').id)))
    .post('/:id/cancel', requirePermission('invoices.cancel'), validate('param', idParam), validate('json', cancelInvoiceSchema), async (c) =>
      c.json(await service.cancel(c.var.user, c.req.valid('param').id, c.req.valid('json').motive)),
    )
    .post('/:id/email', validate('param', idParam), validate('json', emailDocumentSchema), async (c) => {
      await service.email(c.var.user, c.req.valid('param').id, c.req.valid('json').to)
      return c.body(null, 204)
    })
    .get('/:id/pdf', validate('param', idParam), async (c) => {
      const { number, pdf } = await service.pdf(c.var.user, c.req.valid('param').id)
      return pdfResponse(pdf, `factura-${formatInvoiceNumber(number)}`)
    })
    .get('/:id/xml', validate('param', idParam), async (c) => {
      const { number, xml } = await service.xml(c.var.user, c.req.valid('param').id)
      return xmlResponse(xml, `factura-${formatInvoiceNumber(number)}`)
    })
}

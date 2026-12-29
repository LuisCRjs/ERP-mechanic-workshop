import {
  bankAccountInputSchema,
  cancelCustomerPaymentSchema,
  customerPaymentInputSchema,
  formatSaleNoteNumber,
  invoiceChoiceSchema,
  searchCollectionsSchema,
} from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { pdfResponse } from '../../lib/pdf/response.ts'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission } from '../../middleware/auth.ts'
import type { PaymentsService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })
const orderParam = z.object({ orderId: z.uuid('Id inválido') })

/**
 * Mostrador (admin, recepción, caja) cobra, devuelve y consulta los cobros;
 * cancelar un cobro: solo admin. El mecánico no tiene acceso.
 */
const counter = requirePermission('payments.collect')
const admin = requirePermission('payments.cancel')
const settings = requirePermission('workshop.manage')

export function paymentsRoutes(service: PaymentsService) {
  return new Hono<AuthedEnv>()
    .use(counter)
    .get('/', validate('query', searchCollectionsSchema), async (c) =>
      c.json(await service.collections(c.var.user, c.req.valid('query'))),
    )
    .get('/orders/:orderId', validate('param', orderParam), async (c) =>
      c.json(await service.forOrder(c.var.user, c.req.valid('param').orderId)),
    )
    .post('/orders/:orderId', validate('param', orderParam), validate('json', customerPaymentInputSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('param').orderId, c.req.valid('json')), 201),
    )
    .put('/orders/:orderId/invoice-choice', validate('param', orderParam), validate('json', invoiceChoiceSchema), async (c) =>
      c.json(await service.setWantsInvoice(c.var.user, c.req.valid('param').orderId, c.req.valid('json').wantsInvoice)),
    )
    .post('/orders/:orderId/note', validate('param', orderParam), async (c) =>
      c.json(await service.createNote(c.var.user, c.req.valid('param').orderId), 201),
    )
    .get('/orders/:orderId/note.pdf', validate('param', orderParam), async (c) => {
      const { number, pdf } = await service.notePdf(c.var.user, c.req.valid('param').orderId)
      return pdfResponse(pdf, formatSaleNoteNumber(number))
    })
    /** Cuentas de banco: el mostrador las elige al cobrar; las registra el Administrador. */
    .get('/accounts', async (c) => c.json(await service.accounts(c.var.user)))
    .post('/accounts', settings, validate('json', bankAccountInputSchema), async (c) =>
      c.json(await service.saveAccount(c.var.user, null, c.req.valid('json')), 201),
    )
    .put('/accounts/:id', settings, validate('param', idParam), validate('json', bankAccountInputSchema), async (c) =>
      c.json(await service.saveAccount(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .post('/:id/cancel', admin, validate('param', idParam), validate('json', cancelCustomerPaymentSchema), async (c) =>
      c.json(await service.cancel(c.var.user, c.req.valid('param').id, c.req.valid('json').reason)),
    )
}

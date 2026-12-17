import {
  applyCreditNoteSchema,
  cancelCreditNoteSchema,
  cancelSupplierPaymentSchema,
  creditNoteInputSchema,
  creditNoteMatchInputSchema,
  searchCreditNotesSchema,
  searchPayablesSchema,
  searchSuppliersSchema,
  supplierInputSchema,
  supplierPaymentInputSchema,
} from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole } from '../../middleware/auth.ts'
import type { SuppliersService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/**
 * Mostrador (admin, recepción, caja) consulta y captura proveedores; ver saldos,
 * pagar y registrar notas de crédito: admin y caja; cancelar un pago o una nota: solo admin. El mecánico no tiene acceso.
 * Deben coincidir con `SUPPLIER_ROLES` y `PAYMENT_ROLES` de `@erp/shared`.
 */
const counter = requireRole('admin', 'reception', 'cashier')
const payer = requireRole('admin', 'cashier')
const admin = requireRole('admin')

export function suppliersRoutes(service: SuppliersService) {
  return new Hono<AuthedEnv>()
    .use(counter)
    .get('/', validate('query', searchSuppliersSchema), async (c) =>
      c.json(await service.search(c.var.user, c.req.valid('query'))),
    )
    .get('/payables', payer, validate('query', searchPayablesSchema), async (c) =>
      c.json(await service.payables(c.var.user, c.req.valid('query'))),
    )
    .post('/payments', payer, validate('json', supplierPaymentInputSchema), async (c) =>
      c.json(await service.createPayment(c.var.user, c.req.valid('json')), 201),
    )
    .post('/payments/:id/cancel', admin, validate('param', idParam), validate('json', cancelSupplierPaymentSchema), async (c) =>
      c.json(await service.cancelPayment(c.var.user, c.req.valid('param').id, c.req.valid('json').reason)),
    )
    .get('/credit-notes', payer, validate('query', searchCreditNotesSchema), async (c) =>
      c.json(await service.searchCreditNotes(c.var.user, c.req.valid('query'))),
    )
    .post('/credit-notes/match', payer, validate('json', creditNoteMatchInputSchema), async (c) =>
      c.json(await service.matchCreditNote(c.var.user, c.req.valid('json'))),
    )
    .post('/credit-notes', payer, validate('json', creditNoteInputSchema), async (c) =>
      c.json(await service.createCreditNote(c.var.user, c.req.valid('json')), 201),
    )
    .get('/credit-notes/:id', payer, validate('param', idParam), async (c) =>
      c.json(await service.getCreditNote(c.var.user, c.req.valid('param').id)),
    )
    .post('/credit-notes/:id/apply', payer, validate('param', idParam), validate('json', applyCreditNoteSchema), async (c) =>
      c.json(await service.applyCreditNote(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .post('/credit-notes/:id/cancel', admin, validate('param', idParam), validate('json', cancelCreditNoteSchema), async (c) =>
      c.json(await service.cancelCreditNote(c.var.user, c.req.valid('param').id, c.req.valid('json').reason)),
    )
    .get('/:id', validate('param', idParam), async (c) => c.json(await service.get(c.var.user, c.req.valid('param').id)))
    .get('/:id/payments', payer, validate('param', idParam), async (c) =>
      c.json(await service.payments(c.var.user, c.req.valid('param').id)),
    )
    .post('/', validate('json', supplierInputSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', validate('param', idParam), validate('json', supplierInputSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
}

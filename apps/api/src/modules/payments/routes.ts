import { cancelCustomerPaymentSchema, customerPaymentInputSchema, searchCollectionsSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole } from '../../middleware/auth.ts'
import type { PaymentsService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })
const orderParam = z.object({ orderId: z.uuid('Id inválido') })

/**
 * Mostrador (admin, recepción, caja) cobra, devuelve y consulta los cobros;
 * cancelar un cobro: solo admin. Deben coincidir con `COLLECT_ROLES` y
 * `canCancelCustomerPayments` de `@erp/shared`. El mecánico no tiene acceso.
 */
const counter = requireRole('admin', 'reception', 'cashier')
const admin = requireRole('admin')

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
    .post('/:id/cancel', admin, validate('param', idParam), validate('json', cancelCustomerPaymentSchema), async (c) =>
      c.json(await service.cancel(c.var.user, c.req.valid('param').id, c.req.valid('json').reason)),
    )
}

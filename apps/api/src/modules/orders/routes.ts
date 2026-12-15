import { createOrderSchema, searchOrdersSchema, updateOrderSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole } from '../../middleware/auth.ts'
import type { OrdersService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/**
 * Mostrador (admin, recepción, caja) consulta, crea y edita órdenes.
 * El mecánico no tiene acceso: tendrá su propia vista más adelante.
 */
const counter = requireRole('admin', 'reception', 'cashier')

export function ordersRoutes(service: OrdersService) {
  return new Hono<AuthedEnv>()
    .use(counter)
    .get('/', validate('query', searchOrdersSchema), async (c) =>
      c.json(await service.search(c.var.user, c.req.valid('query'))),
    )
    .get('/:id', validate('param', idParam), async (c) =>
      c.json(await service.get(c.var.user, c.req.valid('param').id)),
    )
    .post('/', validate('json', createOrderSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', validate('param', idParam), validate('json', updateOrderSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
}

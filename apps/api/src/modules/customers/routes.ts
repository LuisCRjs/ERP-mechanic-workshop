import { searchCustomersSchema, customerInputSchema, importCustomersSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole, requireSession } from '../../middleware/auth.ts'
import type { CustomersService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/** Todos los roles consultan clientes; solo mostrador (admin, recepción, caja) los da de alta o edita. */
const canEdit = requireRole('admin', 'reception', 'cashier')

export function customersRoutes(service: CustomersService) {
  return new Hono<AuthedEnv>()
    .use(requireSession)
    .get('/', validate('query', searchCustomersSchema), async (c) =>
      c.json(await service.search(c.var.user, c.req.valid('query'))),
    )
    .post('/import', requireRole('admin'), validate('json', importCustomersSchema), async (c) =>
      c.json(await service.importMany(c.var.user, c.req.valid('json'))),
    )
    .get('/:id', validate('param', idParam), async (c) =>
      c.json(await service.get(c.var.user, c.req.valid('param').id)),
    )
    .post('/', canEdit, validate('json', customerInputSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', canEdit, validate('param', idParam), validate('json', customerInputSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
}

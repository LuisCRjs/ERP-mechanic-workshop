import { categoryInputSchema, searchServicesSchema, serviceInputSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole, requireSession } from '../../middleware/auth.ts'
import type { ServicesService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/** Todos consultan (el mecánico, sin precios); mostrador da de alta y edita. */
const canEdit = requireRole('admin', 'reception', 'cashier')

export function servicesRoutes(service: ServicesService) {
  return new Hono<AuthedEnv>()
    .use(requireSession)
    .get('/categories', async (c) => c.json(await service.listCategories(c.var.user)))
    .post('/categories', canEdit, validate('json', categoryInputSchema), async (c) =>
      c.json(await service.createCategory(c.var.user, c.req.valid('json')), 201),
    )
    .put('/categories/:id', canEdit, validate('param', idParam), validate('json', categoryInputSchema), async (c) =>
      c.json(await service.updateCategory(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .get('/', validate('query', searchServicesSchema), async (c) =>
      c.json(await service.search(c.var.user, c.req.valid('query'))),
    )
    .get('/:id', validate('param', idParam), async (c) => c.json(await service.get(c.var.user, c.req.valid('param').id)))
    .post('/', canEdit, validate('json', serviceInputSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', canEdit, validate('param', idParam), validate('json', serviceInputSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
}

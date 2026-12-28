import { categoryInputSchema, searchServicesSchema, serviceInputSchema, servicePackageInputSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole } from '../../middleware/auth.ts'
import type { ServicesService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/** Solo el mostrador (admin, recepción, caja); el mecánico no entra aquí. */
const counter = requireRole('admin', 'reception', 'cashier')

export function servicesRoutes(service: ServicesService) {
  return new Hono<AuthedEnv>()
    .use(counter)
    .get('/categories', async (c) => c.json(await service.listCategories(c.var.user)))
    .post('/categories', validate('json', categoryInputSchema), async (c) =>
      c.json(await service.createCategory(c.var.user, c.req.valid('json')), 201),
    )
    .put('/categories/:id', validate('param', idParam), validate('json', categoryInputSchema), async (c) =>
      c.json(await service.updateCategory(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .get('/packages', async (c) => c.json(await service.listPackages(c.var.user)))
    .post('/packages', validate('json', servicePackageInputSchema), async (c) =>
      c.json(await service.createPackage(c.var.user, c.req.valid('json')), 201),
    )
    .put('/packages/:id', validate('param', idParam), validate('json', servicePackageInputSchema), async (c) =>
      c.json(await service.updatePackage(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .delete('/packages/:id', validate('param', idParam), async (c) => {
      await service.deletePackage(c.var.user, c.req.valid('param').id)
      return c.body(null, 204)
    })
    .get('/', validate('query', searchServicesSchema), async (c) =>
      c.json(await service.search(c.var.user, c.req.valid('query'))),
    )
    .get('/:id', validate('param', idParam), async (c) => c.json(await service.get(c.var.user, c.req.valid('param').id)))
    .post('/', validate('json', serviceInputSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', validate('param', idParam), validate('json', serviceInputSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
}

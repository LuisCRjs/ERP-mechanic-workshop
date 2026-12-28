import { importVehiclesSchema, resolveModelSchema, searchVehiclesSchema, vehicleInputSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission } from '../../middleware/auth.ts'
import type { VehiclesService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/** Solo el mostrador (admin, recepción, caja); el mecánico no entra aquí. */
const counter = requirePermission('vehicles.edit')

export function vehiclesRoutes(service: VehiclesService) {
  return new Hono<AuthedEnv>()
    .use(counter)
    // Catálogo de marcas y modelos (antes de '/:id').
    .get('/makes', async (c) => c.json(await service.listMakes(c.var.user)))
    .get('/models', validate('query', z.object({ makeId: z.uuid().optional().catch(undefined) })), async (c) =>
      c.json(await service.listModels(c.var.user, { makeId: c.req.valid('query').makeId })),
    )
    .post('/models', validate('json', resolveModelSchema), async (c) =>
      c.json(await service.resolveModel(c.var.user, c.req.valid('json')), 201),
    )
    .post('/import', requirePermission('vehicles.import'), validate('json', importVehiclesSchema), async (c) =>
      c.json(await service.importMany(c.var.user, c.req.valid('json'))),
    )
    .get('/', validate('query', searchVehiclesSchema), async (c) =>
      c.json(await service.search(c.var.user, c.req.valid('query'))),
    )
    .get('/:id', validate('param', idParam), async (c) =>
      c.json(await service.get(c.var.user, c.req.valid('param').id)),
    )
    .post('/', validate('json', vehicleInputSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', validate('param', idParam), validate('json', vehicleInputSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
}

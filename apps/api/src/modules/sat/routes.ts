import { searchSatProductsSchema, searchSatUnitsSchema } from '@erp/shared'
import { Hono } from 'hono'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission } from '../../middleware/auth.ts'
import type { SatService } from './service.ts'

/** Los usa quien da de alta refacciones y servicios, y quien factura. */
export function satRoutes(service: SatService) {
  return new Hono<AuthedEnv>()
    .use(requirePermission('inventory.edit'))
    .get('/products', validate('query', searchSatProductsSchema), async (c) => c.json(await service.products(c.req.valid('query'))))
    .get('/units', validate('query', searchSatUnitsSchema), async (c) => c.json(await service.units(c.req.valid('query').q)))
}

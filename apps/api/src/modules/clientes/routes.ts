import { buscarClientesSchema, clienteInputSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validar } from '../../lib/validar.ts'
import { type AuthedEnv, requiereRol, requiereSesion } from '../../middleware/auth.ts'
import type { ClientesService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/** Todos los roles consultan clientes; solo mostrador (admin, recepción, caja) los da de alta o edita. */
const puedeEditar = requiereRol('admin', 'recepcion', 'caja')

export function clientesRoutes(service: ClientesService) {
  return new Hono<AuthedEnv>()
    .use(requiereSesion)
    .get('/', validar('query', buscarClientesSchema), async (c) =>
      c.json(await service.buscar(c.var.usuario, c.req.valid('query'))),
    )
    .get('/:id', validar('param', idParam), async (c) =>
      c.json(await service.obtener(c.var.usuario, c.req.valid('param').id)),
    )
    .post('/', puedeEditar, validar('json', clienteInputSchema), async (c) =>
      c.json(await service.crear(c.var.usuario, c.req.valid('json')), 201),
    )
    .put('/:id', puedeEditar, validar('param', idParam), validar('json', clienteInputSchema), async (c) =>
      c.json(await service.actualizar(c.var.usuario, c.req.valid('param').id, c.req.valid('json'))),
    )
}

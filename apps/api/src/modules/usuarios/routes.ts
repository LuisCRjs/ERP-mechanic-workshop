import { actualizarUsuarioSchema, cambiarPasswordSchema, crearUsuarioSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validar } from '../../lib/validar.ts'
import { type AuthedEnv, requiereRol } from '../../middleware/auth.ts'
import type { UsuariosService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

export function usuariosRoutes(service: UsuariosService) {
  return new Hono<AuthedEnv>()
    .use(requiereRol('admin'))
    .get('/', async (c) => c.json(await service.listar(c.var.usuario)))
    .post('/', validar('json', crearUsuarioSchema), async (c) => {
      const usuario = await service.crear(c.var.usuario, c.req.valid('json'), c.req.raw.headers)
      return c.json(usuario, 201)
    })
    .patch('/:id', validar('param', idParam), validar('json', actualizarUsuarioSchema), async (c) => {
      const { id } = c.req.valid('param')
      return c.json(await service.actualizar(c.var.usuario, id, c.req.valid('json'), c.req.raw.headers))
    })
    .put('/:id/password', validar('param', idParam), validar('json', cambiarPasswordSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.cambiarPassword(c.var.usuario, id, c.req.valid('json').password, c.req.raw.headers)
      return c.body(null, 204)
    })
}

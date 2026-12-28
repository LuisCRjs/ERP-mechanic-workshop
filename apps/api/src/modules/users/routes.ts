import { updateUserSchema, changePasswordSchema, createUserSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission } from '../../middleware/auth.ts'
import type { UsersService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

export function usersRoutes(service: UsersService) {
  return new Hono<AuthedEnv>()
    .use(requirePermission('users.manage'))
    .get('/', async (c) => c.json(await service.list(c.var.user)))
    .post('/', validate('json', createUserSchema), async (c) => {
      const user = await service.create(c.var.user, c.req.valid('json'), c.req.raw.headers)
      return c.json(user, 201)
    })
    .patch('/:id', validate('param', idParam), validate('json', updateUserSchema), async (c) => {
      const { id } = c.req.valid('param')
      return c.json(await service.update(c.var.user, id, c.req.valid('json'), c.req.raw.headers))
    })
    .put('/:id/password', validate('param', idParam), validate('json', changePasswordSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.changePassword(c.var.user, id, c.req.valid('json').password, c.req.raw.headers)
      return c.body(null, 204)
    })
}

import { cancelExpenseSchema, cfdiUuidSchema, expenseInputSchema, searchExpensesSchema } from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole } from '../../middleware/auth.ts'
import type { ExpensesService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })

/**
 * Gastos: los registran y consultan Administrador, Recepción y Caja; cancelar,
 * solo el Administrador. El mecánico no tiene acceso. Coincide con `EXPENSE_ROLES`.
 */
const counter = requireRole('admin', 'reception', 'cashier')
const admin = requireRole('admin')

export function expensesRoutes(service: ExpensesService) {
  return new Hono<AuthedEnv>()
    .use(counter)
    .get('/', validate('query', searchExpensesSchema), async (c) => c.json(await service.search(c.var.user, c.req.valid('query'))))
    .get('/by-cfdi/:uuid', validate('param', z.object({ uuid: cfdiUuidSchema })), async (c) =>
      c.json(await service.byCfdiUuid(c.var.user, c.req.valid('param').uuid)),
    )
    .get('/:id', validate('param', idParam), async (c) => c.json(await service.get(c.var.user, c.req.valid('param').id)))
    .post('/', validate('json', expenseInputSchema), async (c) => c.json(await service.create(c.var.user, c.req.valid('json')), 201))
    .put('/:id', validate('param', idParam), validate('json', expenseInputSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .post('/:id/cancel', admin, validate('param', idParam), validate('json', cancelExpenseSchema), async (c) =>
      c.json(await service.cancel(c.var.user, c.req.valid('param').id, c.req.valid('json').reason)),
    )
}

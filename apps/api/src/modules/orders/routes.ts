import {
  changeOrderStatusSchema,
  createOrderSchema,
  formatOrderNumber,
  orderDiscountSchema,
  orderItemInputSchema,
  searchOrdersSchema,
  updateOrderSchema,
} from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requireRole } from '../../middleware/auth.ts'
import type { OrdersService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })
const itemParam = z.object({ id: z.uuid('Id inválido'), itemId: z.uuid('Id inválido') })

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
    .get('/receivables', async (c) => c.json(await service.receivables(c.var.user)))
    .get('/:id', validate('param', idParam), async (c) =>
      c.json(await service.get(c.var.user, c.req.valid('param').id)),
    )
    .get('/:id/vehicle-parts', validate('param', idParam), async (c) =>
      c.json(await service.vehicleHistory(c.var.user, c.req.valid('param').id)),
    )
    .get('/:id/stock', validate('param', idParam), async (c) =>
      c.json(await service.stock(c.var.user, c.req.valid('param').id)),
    )
    .get('/:id/history', validate('param', idParam), async (c) =>
      c.json(await service.history(c.var.user, c.req.valid('param').id)),
    )
    .post('/:id/status', validate('param', idParam), validate('json', changeOrderStatusSchema), async (c) =>
      c.json(await service.changeStatus(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .post('/', validate('json', createOrderSchema), async (c) =>
      c.json(await service.create(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', validate('param', idParam), validate('json', updateOrderSchema), async (c) =>
      c.json(await service.update(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .post('/:id/items', validate('param', idParam), validate('json', orderItemInputSchema), async (c) =>
      c.json(await service.addItem(c.var.user, c.req.valid('param').id, c.req.valid('json')), 201),
    )
    .put('/:id/items/:itemId', validate('param', itemParam), validate('json', orderItemInputSchema), async (c) => {
      const { id, itemId } = c.req.valid('param')
      return c.json(await service.updateItem(c.var.user, id, itemId, c.req.valid('json')))
    })
    .delete('/:id/items/:itemId', validate('param', itemParam), async (c) => {
      const { id, itemId } = c.req.valid('param')
      return c.json(await service.deleteItem(c.var.user, id, itemId))
    })
    .put('/:id/discount', validate('param', idParam), validate('json', orderDiscountSchema), async (c) =>
      c.json(await service.setDiscount(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .get('/:id/quote.pdf', validate('param', idParam), async (c) => {
      const { order, pdf } = await service.quotePdf(c.var.user, c.req.valid('param').id)
      const name = `cotizacion-${formatOrderNumber(order.number)}.pdf`
      // inline: el navegador lo abre en una pestaña y desde ahí se descarga o imprime.
      return c.body(new Uint8Array(pdf), 200, {
        'content-type': 'application/pdf',
        'content-disposition': `inline; filename="${name}"`,
        'cache-control': 'no-store',
      })
    })
}

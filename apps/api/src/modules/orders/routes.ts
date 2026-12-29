import {
  addPackageSchema,
  dismissDraftSchema,
  itemDraftsInputSchema,
  inspectionInputSchema,
  inspectionPointParam,
  pauseWorkSchema,
  PHOTO_MAX_BYTES,
  photoUploadSchema,
  taskDoneSchema,
  orderPartsInputSchema,
  partPriceDecisionSchema,
  partRequestActionSchema,
  rejectPartSchema,
  assignMechanicSchema,
  changeOrderStatusSchema,
  createOrderSchema,
  formatOrderNumber,
  orderDiagnosisSchema,
  orderDiscountSchema,
  orderItemInputSchema,
  orderNoteInputSchema,
  quoteSentSchema,
  searchOrdersSchema,
  searchSalesSchema,
  takeOrderSchema,
  updateOrderSchema,
} from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { bodyLimit } from 'hono/body-limit'
import { pdfResponse } from '../../lib/pdf/response.ts'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission } from '../../middleware/auth.ts'
import type { OrdersService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })
const itemParam = z.object({ id: z.uuid('Id inválido'), itemId: z.uuid('Id inválido') })

const pointParam = z.object({ id: z.uuid('Id inválido'), point: inspectionPointParam })
const draftParam = z.object({ id: z.uuid('Id inválido'), draftId: z.uuid('Id inválido') })
const photoParam = z.object({ id: z.uuid('Id inválido'), photoId: z.uuid('Id inválido') })

const photoResponse = ({ data, mimeType }: { data: Buffer; mimeType: string }) =>
  new Response(new Uint8Array(data), {
    // Una foto nunca cambia: se puede guardar en el dispositivo.
    headers: { 'content-type': mimeType, 'cache-control': 'private, max-age=31536000, immutable' },
  })

/**
 * Mostrador (admin, recepción, caja) consulta, crea y edita órdenes.
 * El mecánico no entra aquí: usa `/api/work`, sin precios y solo con sus órdenes.
 */
const counter = requirePermission('orders.use')

export function ordersRoutes(service: OrdersService) {
  return new Hono<AuthedEnv>()
    .use(counter)
    .get('/', validate('query', searchOrdersSchema), async (c) =>
      c.json(await service.search(c.var.user, c.req.valid('query'))),
    )
    .get('/receivables', async (c) => c.json(await service.receivables(c.var.user)))
    /** Ventas sin factura, por el comprobante que les toca. */
    .get('/sales', validate('query', searchSalesSchema), async (c) => c.json(await service.sales(c.var.user, c.req.valid('query').month)))
    .get('/pending', async (c) => c.json(await service.pending(c.var.user)))
    // Piezas de las órdenes aprobadas: por pedir, en camino, por capturar y por devolver.
    .get('/parts', async (c) => c.json(await service.pendingParts(c.var.user)))
    .post('/parts/order', validate('json', orderPartsInputSchema), async (c) => {
      await service.orderFromSupplier(c.var.user, c.req.valid('json'))
      return c.body(null, 204)
    })
    .post('/parts/:id/action', validate('param', idParam), validate('json', partRequestActionSchema), async (c) => {
      await service.requestAction(c.var.user, c.req.valid('param').id, c.req.valid('json').action)
      return c.body(null, 204)
    })
    .post(
      '/parts/:id/price',
      requirePermission('orders.decidePrice'),
      validate('param', idParam),
      validate('json', partPriceDecisionSchema),
      async (c) => {
        await service.decidePrice(c.var.user, c.req.valid('param').id, c.req.valid('json').decision)
        return c.body(null, 204)
      },
    )
    .get('/:id/parts', validate('param', idParam), async (c) =>
      c.json(await service.orderParts(c.var.user, c.req.valid('param').id)),
    )
    // Lo que pidió el mecánico en genérico: se cambia por una partida real o se descarta.
    .get('/drafts', async (c) => c.json(await service.draftOrders(c.var.user)))
    .get('/:id/drafts', validate('param', idParam), async (c) => c.json(await service.itemDrafts(c.var.user, c.req.valid('param').id)))
    .post('/:id/drafts/:draftId/item', validate('param', draftParam), validate('json', orderItemInputSchema), async (c) => {
      const { id, draftId } = c.req.valid('param')
      return c.json(await service.addItem(c.var.user, id, c.req.valid('json'), draftId), 201)
    })
    .post('/:id/drafts/:draftId/dismiss', validate('param', draftParam), validate('json', dismissDraftSchema), async (c) => {
      const { id, draftId } = c.req.valid('param')
      await service.dismissDraft(c.var.user, id, draftId, c.req.valid('json').reason)
      return c.json(await service.get(c.var.user, id))
    })
    .delete('/:id/drafts/:draftId', validate('param', draftParam), async (c) => {
      const { id, draftId } = c.req.valid('param')
      await service.removeDraft(c.var.user, id, draftId)
      return c.json(await service.get(c.var.user, id))
    })
    .post('/:id/packages', validate('param', idParam), validate('json', addPackageSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.addPackage(c.var.user, id, c.req.valid('json').packageId)
      return c.json(await service.get(c.var.user, id), 201)
    })
    // En qué va cada orden en proceso.
    .get('/floor', async (c) => c.json(await service.floor(c.var.user)))
    .get('/:id/work', validate('param', idParam), async (c) => c.json(await service.orderWork(c.var.user, c.req.valid('param').id)))
    .get('/:id/photos/:photoId', validate('param', photoParam), async (c) => {
      const { id, photoId } = c.req.valid('param')
      return photoResponse(await service.getPhoto(c.var.user, id, photoId))
    })
    .delete('/:id/photos/:photoId', requirePermission('orders.deletePhotos'), validate('param', photoParam), async (c) => {
      const { id, photoId } = c.req.valid('param')
      await service.removePhoto(c.var.user, id, photoId)
      return c.body(null, 204)
    })
    .get('/mechanics', async (c) => c.json(await service.mechanics(c.var.user)))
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
    .put('/:id/quote-sent', validate('param', idParam), validate('json', quoteSentSchema), async (c) =>
      c.json(await service.setQuoteSent(c.var.user, c.req.valid('param').id, c.req.valid('json').sent)),
    )
    .put('/:id/take', validate('param', idParam), validate('json', takeOrderSchema), async (c) =>
      c.json(await service.take(c.var.user, c.req.valid('param').id, c.req.valid('json').take)),
    )
    .put('/:id/mechanic', validate('param', idParam), validate('json', assignMechanicSchema), async (c) =>
      c.json(await service.setMechanic(c.var.user, c.req.valid('param').id, c.req.valid('json').mechanicId)),
    )
    .put('/:id/diagnosis', validate('param', idParam), validate('json', orderDiagnosisSchema), async (c) =>
      c.json(await service.setDiagnosis(c.var.user, c.req.valid('param').id, c.req.valid('json').diagnosis)),
    )
    .post('/:id/notes', validate('param', idParam), validate('json', orderNoteInputSchema), async (c) =>
      c.json(await service.addNote(c.var.user, c.req.valid('param').id, c.req.valid('json').text), 201),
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
      return pdfResponse(pdf, `cotizacion-${formatOrderNumber(order.number)}`)
    })
    .get('/:id/order.pdf', validate('param', idParam), async (c) => {
      const { order, pdf } = await service.orderPdf(c.var.user, c.req.valid('param').id)
      return pdfResponse(pdf, `orden-${formatOrderNumber(order.number)}`)
    })
}

/**
 * Vista del mecánico: sus órdenes asignadas. Las respuestas son siempre
 * `WorkOrder` (sin precios); el servicio responde 404 si la orden no es suya.
 */
export function workRoutes(service: OrdersService) {
  return new Hono<AuthedEnv>()
    .use(requirePermission('work.use'))
    .get('/', async (c) => c.json(await service.work(c.var.user)))
    .get('/:id', validate('param', idParam), async (c) =>
      c.json(await service.workDetail(c.var.user, c.req.valid('param').id)),
    )
    .put('/:id/diagnosis', validate('param', idParam), validate('json', orderDiagnosisSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.setDiagnosis(c.var.user, id, c.req.valid('json').diagnosis)
      return c.json(await service.workDetail(c.var.user, id))
    })
    .post('/:id/notes', validate('param', idParam), validate('json', orderNoteInputSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.addNote(c.var.user, id, c.req.valid('json').text)
      return c.json(await service.workDetail(c.var.user, id), 201)
    })
    .post('/:id/items/:itemId/reject', validate('param', itemParam), validate('json', rejectPartSchema), async (c) => {
      const { id, itemId } = c.req.valid('param')
      await service.reject(c.var.user, id, itemId, c.req.valid('json').note)
      return c.json(await service.workDetail(c.var.user, id))
    })
    .post('/:id/drafts', validate('param', idParam), validate('json', itemDraftsInputSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.addDrafts(c.var.user, id, c.req.valid('json'))
      return c.json(await service.workDetail(c.var.user, id), 201)
    })
    .delete('/:id/drafts/:draftId', validate('param', draftParam), async (c) => {
      const { id, draftId } = c.req.valid('param')
      await service.removeDraft(c.var.user, id, draftId)
      return c.json(await service.workDetail(c.var.user, id))
    })
    .post('/:id/pause', validate('param', idParam), validate('json', pauseWorkSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.pauseWork(c.var.user, id, c.req.valid('json'))
      return c.json(await service.workDetail(c.var.user, id))
    })
    .post('/:id/resume', validate('param', idParam), async (c) => {
      const { id } = c.req.valid('param')
      await service.resumeWork(c.var.user, id)
      return c.json(await service.workDetail(c.var.user, id))
    })
    .put('/:id/items/:itemId/done', validate('param', itemParam), validate('json', taskDoneSchema), async (c) => {
      const { id, itemId } = c.req.valid('param')
      await service.setTaskDone(c.var.user, id, itemId, c.req.valid('json').done)
      return c.json(await service.workDetail(c.var.user, id))
    })
    .put('/:id/inspection/:point', validate('param', pointParam), validate('json', inspectionInputSchema), async (c) => {
      const { id, point } = c.req.valid('param')
      await service.setInspection(c.var.user, id, point, c.req.valid('json'))
      return c.json(await service.workDetail(c.var.user, id))
    })
    .get('/:id/visits', validate('param', idParam), async (c) =>
      c.json(await service.vehicleVisits(c.var.user, c.req.valid('param').id)),
    )
    // El cuerpo es la imagen tal cual, como el logo del taller.
    .post(
      '/:id/photos',
      validate('param', idParam),
      validate('query', photoUploadSchema),
      bodyLimit({ maxSize: PHOTO_MAX_BYTES, onError: (c) => c.json({ error: 'La foto debe pesar máximo 5 MB' }, 413) }),
      async (c) => {
        const { id } = c.req.valid('param')
        await service.addPhoto(c.var.user, id, c.req.valid('query').stage, Buffer.from(await c.req.arrayBuffer()))
        return c.json(await service.workDetail(c.var.user, id), 201)
      },
    )
    .get('/:id/photos/:photoId', validate('param', photoParam), async (c) => {
      const { id, photoId } = c.req.valid('param')
      return photoResponse(await service.getPhoto(c.var.user, id, photoId))
    })
    .delete('/:id/photos/:photoId', validate('param', photoParam), async (c) => {
      const { id, photoId } = c.req.valid('param')
      await service.removePhoto(c.var.user, id, photoId)
      return c.json(await service.workDetail(c.var.user, id))
    })
    .post('/:id/status', validate('param', idParam), validate('json', changeOrderStatusSchema), async (c) => {
      const { id } = c.req.valid('param')
      await service.changeStatus(c.var.user, id, c.req.valid('json'))
      return c.json(await service.workDetail(c.var.user, id))
    })
}

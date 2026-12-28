import {
  adjustmentInputSchema,
  brandInputSchema,
  cancelReceiptSchema,
  cfdiMatchInputSchema,
  MAX_INVOICE_PDF_BYTES,
  proposePartsInputSchema,
  categoryInputSchema,
  createPartSchema,
  byNumberQuerySchema,
  importApplicationsSchema,
  importEquivalencesSchema,
  linkEquivalentsSchema,
  pageSchema,
  partApplicationInputSchema,
  partApplicationsInputSchema,
  partsForVehicleQuerySchema,
  partInputSchema,
  partSupplierInputSchema,
  priceListInputSchema,
  receiptInputSchema,
  searchPartsSchema,
  searchReceiptsSchema,
} from '@erp/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { BusinessError } from '../../lib/errors.ts'
import { validate } from '../../lib/validate.ts'
import { type AuthedEnv, requirePermission, requireSession } from '../../middleware/auth.ts'
import type { InventoryService } from './service.ts'

const idParam = z.object({ id: z.uuid('Id inválido') })
const appParam = z.object({ id: z.uuid('Id inválido'), applicationId: z.uuid('Id inválido') })
const otherParam = z.object({ id: z.uuid('Id inválido'), otherId: z.uuid('Id inválido') })
const supplierParam = z.object({ id: z.uuid('Id inválido'), supplierId: z.uuid('Id inválido') })
const priceListQuery = z.object({ priceListId: z.uuid().optional().catch(undefined) })

/**
 * Todos consultan refacciones y existencias (el mecánico, sin costos ni
 * precios). Mostrador (admin, recepción, caja) edita el catálogo y captura
 * entradas. Ajustes, cancelar entradas, listas de precios y prioridad de
 * marcas: solo Administrador.
 */
const counter = requirePermission('inventory.edit')
const admin = requirePermission('inventory.manage')

export function inventoryRoutes(service: InventoryService) {
  const brands = new Hono<AuthedEnv>()
    .get('/', async (c) => c.json(await service.listBrands(c.var.user)))
    .post('/', counter, validate('json', brandInputSchema), async (c) =>
      c.json(await service.createBrand(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', admin, validate('param', idParam), validate('json', brandInputSchema), async (c) =>
      c.json(await service.updateBrand(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )

  const categories = new Hono<AuthedEnv>()
    .get('/', async (c) => c.json(await service.listCategories(c.var.user)))
    .post('/', counter, validate('json', categoryInputSchema), async (c) =>
      c.json(await service.createCategory(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', counter, validate('param', idParam), validate('json', categoryInputSchema), async (c) =>
      c.json(await service.updateCategory(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )

  const priceLists = new Hono<AuthedEnv>()
    .get('/', counter, async (c) => c.json(await service.listPriceLists(c.var.user)))
    .post('/', admin, validate('json', priceListInputSchema), async (c) =>
      c.json(await service.createPriceList(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', admin, validate('param', idParam), validate('json', priceListInputSchema), async (c) =>
      c.json(await service.updatePriceList(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )

  const parts = new Hono<AuthedEnv>()
    .get('/', validate('query', searchPartsSchema), async (c) =>
      c.json(await service.searchParts(c.var.user, c.req.valid('query'))),
    )
    .get('/for-vehicle', validate('query', partsForVehicleQuerySchema), async (c) =>
      c.json(await service.forVehicle(c.var.user, c.req.valid('query'))),
    )
    .get('/by-number', validate('query', byNumberQuerySchema), async (c) => {
      const { number, excludeId } = c.req.valid('query')
      return c.json(await service.byNumber(c.var.user, number, excludeId))
    })
    .post('/equivalents', counter, validate('json', linkEquivalentsSchema), async (c) => {
      await service.linkEquivalents(c.var.user, c.req.valid('json'))
      return c.body(null, 204)
    })
    .post('/import/applications', counter, validate('json', importApplicationsSchema), async (c) =>
      c.json(await service.importApplications(c.var.user, c.req.valid('json'))),
    )
    .post('/import/equivalences', counter, validate('json', importEquivalencesSchema), async (c) =>
      c.json(await service.importEquivalences(c.var.user, c.req.valid('json'))),
    )
    .get('/:id', validate('param', idParam), async (c) => c.json(await service.getPart(c.var.user, c.req.valid('param').id)))
    .get('/:id/applications', validate('param', idParam), async (c) =>
      c.json(await service.listApplications(c.var.user, c.req.valid('param').id)),
    )
    .post('/:id/applications', counter, validate('param', idParam), validate('json', partApplicationInputSchema), async (c) =>
      c.json(await service.addApplication(c.var.user, c.req.valid('param').id, c.req.valid('json')), 201),
    )
    .delete('/:id/applications/:applicationId', counter, validate('param', appParam), async (c) => {
      const { id, applicationId } = c.req.valid('param')
      return c.json(await service.removeApplication(c.var.user, id, applicationId))
    })
    .delete('/:id/equivalents/:otherId', counter, validate('param', otherParam), async (c) => {
      const { id, otherId } = c.req.valid('param')
      await service.unlinkEquivalent(c.var.user, id, otherId)
      return c.body(null, 204)
    })
    .put('/:id/applications', counter, validate('param', idParam), validate('json', partApplicationsInputSchema), async (c) =>
      c.json(await service.setApplications(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .get('/:id/equivalents', validate('param', idParam), validate('query', priceListQuery), async (c) =>
      c.json(await service.equivalents(c.var.user, c.req.valid('param').id, c.req.valid('query').priceListId)),
    )
    .get('/:id/movements', counter, validate('param', idParam), validate('query', pageSchema), async (c) =>
      c.json(await service.movements(c.var.user, c.req.valid('param').id, c.req.valid('query').page)),
    )
    .post('/', counter, validate('json', createPartSchema), async (c) =>
      c.json(await service.createPart(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', counter, validate('param', idParam), validate('json', partInputSchema), async (c) =>
      c.json(await service.updatePart(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .get('/:id/suppliers', counter, validate('param', idParam), async (c) =>
      c.json(await service.listPartSuppliers(c.var.user, c.req.valid('param').id)),
    )
    .put('/:id/suppliers', counter, validate('param', idParam), validate('json', partSupplierInputSchema), async (c) =>
      c.json(await service.setPartSupplier(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .delete('/:id/suppliers/:supplierId', counter, validate('param', supplierParam), async (c) => {
      const { id, supplierId } = c.req.valid('param')
      return c.json(await service.removePartSupplier(c.var.user, id, supplierId))
    })
    .post('/:id/adjustments', admin, validate('param', idParam), validate('json', adjustmentInputSchema), async (c) =>
      c.json(await service.adjust(c.var.user, c.req.valid('param').id, c.req.valid('json')), 201),
    )

  const receipts = new Hono<AuthedEnv>()
    .use(counter)
    .get('/', validate('query', searchReceiptsSchema), async (c) =>
      c.json(await service.searchReceipts(c.var.user, c.req.valid('query'))),
    )
    .post('/cfdi-match', validate('json', cfdiMatchInputSchema), async (c) =>
      c.json(await service.cfdiMatch(c.var.user, c.req.valid('json'))),
    )
    .post('/read-pdf', async (c) => {
      const file = (await c.req.parseBody())['file']
      if (!(file instanceof File) || file.type !== 'application/pdf') throw new BusinessError(400, 'Sube el PDF de la factura')
      if (file.size > MAX_INVOICE_PDF_BYTES) throw new BusinessError(400, 'El PDF pesa más de 5 MB')
      return c.json(await service.readInvoicePdf(c.var.user, new Uint8Array(await file.arrayBuffer())))
    })
    .post('/propose', validate('json', proposePartsInputSchema), async (c) =>
      c.json(await service.proposeParts(c.var.user, c.req.valid('json'))),
    )
    .get('/:id', validate('param', idParam), async (c) => c.json(await service.getReceipt(c.var.user, c.req.valid('param').id)))
    .get('/:id/returnable', validate('param', idParam), async (c) =>
      c.json(await service.returnableLines(c.var.user, c.req.valid('param').id)),
    )
    .post('/', validate('json', receiptInputSchema), async (c) =>
      c.json(await service.createReceipt(c.var.user, c.req.valid('json')), 201),
    )
    .put('/:id', validate('param', idParam), validate('json', receiptInputSchema), async (c) =>
      c.json(await service.updateReceipt(c.var.user, c.req.valid('param').id, c.req.valid('json'))),
    )
    .delete('/:id', validate('param', idParam), async (c) => {
      await service.deleteReceipt(c.var.user, c.req.valid('param').id)
      return c.body(null, 204)
    })
    .post('/:id/apply', validate('param', idParam), async (c) =>
      c.json(await service.applyReceipt(c.var.user, c.req.valid('param').id)),
    )
    .post('/:id/cancel', admin, validate('param', idParam), validate('json', cancelReceiptSchema), async (c) =>
      c.json(await service.cancelReceipt(c.var.user, c.req.valid('param').id, c.req.valid('json').reason)),
    )

  return new Hono<AuthedEnv>()
    .use(requireSession)
    .route('/brands', brands)
    .route('/categories', categories)
    .route('/price-lists', priceLists)
    .route('/parts', parts)
    .route('/receipts', receipts)
}

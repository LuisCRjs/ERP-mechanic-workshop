import {
  applicationLabel,
  importResultSchema,
  brandSchema,
  partApplicationSchema,
  vehicleModelSchema,
  vehiclePartSchema,
  categorySchema,
  customerSchema,
  orderDetailSchema,
  orderSchema,
  partListSchema,
  partSchema,
  partSummarySchema,
  priceListSchema,
  receiptListSchema,
  receiptSchema,
  serviceSchema,
  stockMovementListSchema,
  supplierListSchema,
  supplierSchema,
  vehicleSchema,
} from '@erp/shared'
import { DEFAULT_WORKSHOP_ID } from '@erp/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, createTestEnv, partInput, supplierInput } from './helpers.ts'

let env: Awaited<ReturnType<typeof createTestEnv>>
let adminCookie: string
let receptionCookie: string
let mechanicCookie: string

async function json<T>(res: Response, status: number, schema: { parse: (v: unknown) => T }) {
  const body = await res.json()
  expect(res.status, JSON.stringify(body)).toBe(status)
  return schema.parse(body)
}

const call = (method: string, path: string, body?: unknown, cookie = adminCookie) =>
  env.request(path, { method, cookie, body })

async function createUser(role: string, email: string) {
  const res = await call('POST', '/api/users', { name: `Usuario ${role}`, email, password: 'secreto-123', role })
  expect(res.status).toBe(201)
  return env.login(email, 'secreto-123')
}

const getPart = async (id: string, cookie = adminCookie) => json(await call('GET', `/api/inventory/parts/${id}`, undefined, cookie), 200, partSchema)
const priceIn = (p: { prices: { priceListName: string; price: string; marginPercent: string | null }[] }, list: string) =>
  p.prices.find((x) => x.priceListName === list)

// Catálogo compartido entre los describe.
let gonher: string
let fram: string
let filters: string
let gp153: string
let ph2870: string
let nissan: string
let gp160: string

beforeAll(async () => {
  env = await createTestEnv()
  adminCookie = await env.login(ADMIN.email, ADMIN.password)
  receptionCookie = await createUser('reception', 'rec-inv@x.com')
  mechanicCookie = await createUser('mechanic', 'mec-inv@x.com')
})

afterAll(async () => {
  await env?.close()
})

describe('marcas, categorías y listas de precios', () => {
  it('semilla: Menudeo (por defecto, 40%) y Mayoreo (25%)', async () => {
    const lists = await json(await call('GET', '/api/inventory/price-lists'), 200, priceListSchema.array())
    expect(lists.map((l) => [l.name, l.defaultMarginPercent, l.isDefault])).toEqual([
      ['Menudeo', '40.00', true],
      ['Mayoreo', '25.00', false],
    ])
  })

  it('Recepción da de alta marcas sin prioridad; el Administrador la cambia', async () => {
    gonher = (await json(await call('POST', '/api/inventory/brands', { name: 'Gonher', priority: 50 }, receptionCookie), 201, brandSchema)).id
    const created = await json(await call('POST', '/api/inventory/brands', { name: 'Fram', priority: 0 }, receptionCookie), 201, brandSchema)
    expect(created.priority).toBe(0)
    fram = created.id
    expect((await call('PUT', `/api/inventory/brands/${fram}`, { name: 'Fram', priority: 10 }, receptionCookie)).status).toBe(403)
    const updated = await json(await call('PUT', `/api/inventory/brands/${fram}`, { name: 'Fram', priority: 10 }), 200, brandSchema)
    expect(updated.priority).toBe(10)
  })

  it('no repite marcas sin importar mayúsculas', async () => {
    const res = await call('POST', '/api/inventory/brands', { name: 'GONHER' })
    expect(res.status).toBe(409)
    expect(((await res.json()) as { fields: unknown }).fields).toEqual({ name: ['Ya existe esa marca'] })
  })

  it('categoría con clave SAT de 8 dígitos', async () => {
    const bad = await call('POST', '/api/inventory/categories', { name: 'Filtros', satProductKey: '123' })
    expect(bad.status).toBe(400)
    filters = (await json(await call('POST', '/api/inventory/categories', { name: 'Filtro de aceite', satProductKey: '25174004' }), 201, categorySchema)).id
  })
})

describe('refacciones', () => {
  it('alta con folio automático, precios por lista, claves SAT por defecto y existencia inicial', async () => {
    const part = await json(
      await call(
        'POST',
        '/api/inventory/parts',
        partInput({
          name: 'Filtro de aceite',
          brandId: gonher,
          partNumber: 'GP-153',
          categoryId: filters,
          lastCost: '45',
          minStock: '5',
          shelfLocation: 'Anaquel 3-B',
          references: [{ kind: 'oe', brandName: 'Nissan', number: '15208-65F0E' }],
          initialStock: '4',
        }),
        receptionCookie,
      ),
      201,
      partSchema,
    )
    gp153 = part.id
    expect(part.code).toMatch(/^P-\d{6}$/)
    expect(part).toMatchObject({ stock: '4.000', minStock: '5.000', lastCost: '45.0000', satUnitKey: 'H87', satProductKey: '25174004' })
    expect(part.brand?.name).toBe('Gonher')
    expect(part.category?.name).toBe('Filtro de aceite')
    expect(priceIn(part, 'Menudeo')).toMatchObject({ marginPercent: '40.00', price: '63.00' })
    expect(priceIn(part, 'Mayoreo')).toMatchObject({ marginPercent: '25.00', price: '56.25' })
    expect(part.price).toBe('63.00')
  })

  it('el mismo número de parte y marca no se repite, aunque se escriba distinto', async () => {
    const res = await call('POST', '/api/inventory/parts', partInput({ brandId: gonher, partNumber: 'gp 153' }))
    expect(res.status).toBe(409)
    expect(((await res.json()) as { fields: unknown }).fields).toEqual({ partNumber: ['Ya existe una refacción de esa marca con ese número de parte'] })
  })

  it('equivalentes por número original, la marca preferida primero', async () => {
    ph2870 = await env.createPart(adminCookie, {
      name: 'Filtro de aceite',
      brandId: fram,
      partNumber: 'PH-2870',
      lastCost: '70',
      // El Fram sirve para dos originales: Tsuru (A) y Sentra (B).
      references: [
        { kind: 'oe', brandName: 'Nissan', number: '15208 65F0E' },
        { kind: 'oe', brandName: 'Nissan', number: 'B-222' },
      ],
    })
    nissan = await env.createPart(adminCookie, { name: 'Filtro de aceite original', partNumber: '15208-65F0E', origin: 'original', lastCost: '180' })
    gp160 = await env.createPart(adminCookie, {
      name: 'Filtro de aceite Sentra',
      brandId: gonher,
      partNumber: 'GP-160',
      references: [{ kind: 'oe', brandName: 'Nissan', number: 'B222' }],
    })

    const eq = async (id: string) =>
      (await json(await call('GET', `/api/inventory/parts/${id}/equivalents`), 200, partSummarySchema.array())).map((p) => p.partNumber)
    // Gonher GP-153: el Fram (prioridad 10) antes que el original sin marca; no el GP-160 (otro original).
    expect(await eq(gp153)).toEqual(['PH-2870', '15208-65F0E'])
    // El Fram reemplaza los dos originales: ve a ambos Gonher y al Nissan.
    expect((await eq(ph2870)).sort()).toEqual(['15208-65F0E', 'GP-153', 'GP-160'])
    // El original encuentra a quienes lo reemplazan.
    expect((await eq(nissan)).sort()).toEqual(['GP-153', 'PH-2870'])
  })

  it('busca por número de parte, número original, nombre o marca', async () => {
    const search = async (q: string, cookie = adminCookie) =>
      json(await call('GET', `/api/inventory/parts?q=${encodeURIComponent(q)}`, undefined, cookie), 200, partListSchema)
    expect((await search('gp153')).items[0]?.partNumber).toBe('GP-153')
    expect((await search('GP-153')).items[0]?.partNumber).toBe('GP-153')
    expect((await search('15208-65f0e')).items.map((p) => p.partNumber).sort()).toEqual(['15208-65F0E', 'GP-153', 'PH-2870'])
    expect((await search('fram filtro')).items.map((p) => p.partNumber)).toEqual(['PH-2870'])
    // Otras pruebas comparten la base: se revisan solo las refacciones de esta.
    const filtros = (await search('filtro aceite', receptionCookie)).items.map((p) => p.partNumber)
    expect(filtros).toEqual(expect.arrayContaining(['GP-153', 'PH-2870', '15208-65F0E', 'GP-160']))
    // El mecánico ve existencia y ubicación, no costos ni precios.
    const forMechanic = await search('gp-153', mechanicCookie)
    expect(forMechanic.items[0]).toMatchObject({ stock: '4.000', shelfLocation: 'Anaquel 3-B', lastCost: null, price: null })
    expect((await getPart(gp153, mechanicCookie)).prices).toEqual([])
  })

  it('bajo mínimo', async () => {
    const list = await json(await call('GET', '/api/inventory/parts?belowMin=true'), 200, partListSchema)
    expect(list.items.map((p) => p.partNumber)).toEqual(['GP-153'])
  })

  it('al cambiar el costo se recalculan los precios con margen; el precio fijo se queda', async () => {
    const before = await getPart(ph2870)
    const lists = before.prices.map((p) => p.priceListId)
    const updated = await json(
      await call(
        'PUT',
        `/api/inventory/parts/${ph2870}`,
        partInput({
          code: before.code,
          name: before.name,
          brandId: fram,
          partNumber: 'PH-2870',
          lastCost: '80',
          references: before.references.map(({ kind, brandName, number }) => ({ kind, brandName, number })),
          prices: [
            { priceListId: lists[0], marginPercent: '50', price: null },
            { priceListId: lists[1], marginPercent: null, price: '99.90' },
          ],
        }),
        receptionCookie,
      ),
      200,
      partSchema,
    )
    expect(priceIn(updated, 'Menudeo')).toMatchObject({ marginPercent: '50.00', price: '120.00' })
    expect(priceIn(updated, 'Mayoreo')).toMatchObject({ marginPercent: null, price: '99.90' })
  })

  it('una lista nueva da precio a todas las refacciones con su margen', async () => {
    const list = await json(
      await call('POST', '/api/inventory/price-lists', { name: 'Flotilla', defaultMarginPercent: '15', isDefault: false }),
      201,
      priceListSchema,
    )
    expect(priceIn(await getPart(gp153), 'Flotilla')).toMatchObject({ marginPercent: '15.00', price: '51.75' })
    const res = await call('GET', `/api/inventory/parts?q=gp-153&priceListId=${list.id}`)
    expect((await json(res, 200, partListSchema)).items[0]?.price).toBe('51.75')
    expect((await call('POST', '/api/inventory/price-lists', { name: 'Otra', defaultMarginPercent: '1' }, receptionCookie)).status).toBe(403)
  })
})

describe('entradas', () => {
  let receiptId: string
  let pistonId: string
  let counterId: string
  const terms = { paymentTerms: 'cash', dueOn: null, invoiceTotal: null }

  it('el borrador no toca existencias y se puede editar', async () => {
    const piston = await json(await call('POST', '/api/suppliers', supplierInput({ name: 'Refaccionaria El Pistón' })), 201, supplierSchema)
    pistonId = piston.id
    const all = await json(await call('GET', '/api/suppliers?q=mostrador'), 200, supplierListSchema)
    counterId = all.items.find((x) => x.isCounter)!.id
    const draft = await json(
      await call(
        'POST',
        '/api/inventory/receipts',
        {
          supplierId: pistonId,
          ...terms,
          supplierInvoice: 'A-1234',
          receivedOn: '2026-12-15',
          notes: null,
          lines: [{ partId: gp153, quantity: '10', unitCost: '48' }],
        },
        receptionCookie,
      ),
      201,
      receiptSchema,
    )
    receiptId = draft.id
    expect(draft).toMatchObject({ status: 'draft', lineCount: 1, total: '480.00' })
    expect((await getPart(gp153)).stock).toBe('4.000')

    const edited = await json(
      await call(
        'PUT',
        `/api/inventory/receipts/${receiptId}`,
        {
          supplierId: pistonId,
          ...terms,
          supplierInvoice: 'A-1234',
          receivedOn: '2026-12-15',
          notes: null,
          lines: [
            { partId: gp153, quantity: '10', unitCost: '48' },
            { partId: ph2870, quantity: '3', unitCost: '33.3333' },
          ],
        },
        receptionCookie,
      ),
      200,
      receiptSchema,
    )
    expect(edited.lines.map((l) => [l.part.partNumber, l.quantity, l.amount])).toEqual([
      ['GP-153', '10.000', '480.00'],
      ['PH-2870', '3.000', '100.00'],
    ])
    expect(edited.total).toBe('580.00')
  })

  it('aplicar suma existencias, actualiza el último costo y los precios con margen', async () => {
    const applied = await json(await call('POST', `/api/inventory/receipts/${receiptId}/apply`, undefined, receptionCookie), 200, receiptSchema)
    expect(applied.status).toBe('applied')
    expect(applied.appliedBy?.name).toBe('Usuario reception')
    const part = await getPart(gp153)
    expect(part).toMatchObject({ stock: '14.000', lastCost: '48.0000' })
    expect(priceIn(part, 'Menudeo')?.price).toBe('67.20')
    // Precio fijo del Fram en Mayoreo no cambia.
    expect(priceIn(await getPart(ph2870), 'Mayoreo')?.price).toBe('99.90')

    const again = await call('POST', `/api/inventory/receipts/${receiptId}/apply`)
    expect(again.status).toBe(409)
    expect((await call('PUT', `/api/inventory/receipts/${receiptId}`, { receivedOn: '2026-12-15', supplierId: pistonId, ...terms, supplierInvoice: null, notes: null, lines: [{ partId: gp153, quantity: '1', unitCost: '1' }] })).status).toBe(409)
  })

  it('movimientos con la existencia después de cada uno', async () => {
    const list = await json(await call('GET', `/api/inventory/parts/${gp153}/movements`), 200, stockMovementListSchema)
    expect(list.items.map((m) => [m.type, m.quantity, m.balance, m.receipt?.number ?? null])).toEqual([
      ['receipt', '10.000', '14.000', expect.any(Number)],
      ['initial', '4.000', '4.000', null],
    ])
    expect((await call('GET', `/api/inventory/parts/${gp153}/movements`, undefined, mechanicCookie)).status).toBe(403)
  })

  it('cancelar: solo Administrador, con motivo; regresa existencias y costo', async () => {
    expect((await call('POST', `/api/inventory/receipts/${receiptId}/cancel`, { reason: 'Error' }, receptionCookie)).status).toBe(403)
    expect((await call('POST', `/api/inventory/receipts/${receiptId}/cancel`, { reason: '' })).status).toBe(400)
    const cancelled = await json(
      await call('POST', `/api/inventory/receipts/${receiptId}/cancel`, { reason: 'Factura duplicada' }),
      200,
      receiptSchema,
    )
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Factura duplicada' })
    const part = await getPart(gp153)
    expect(part).toMatchObject({ stock: '4.000', lastCost: '45.0000' })
    expect(priceIn(part, 'Menudeo')?.price).toBe('63.00')
    expect((await getPart(ph2870)).lastCost).toBe('80.0000')
  })

  it('un borrador se puede borrar; una aplicada o cancelada no', async () => {
    const draft = await json(
      await call('POST', '/api/inventory/receipts', {
        supplierId: counterId,
        ...terms,
        supplierInvoice: null,
        receivedOn: '2026-12-15',
        notes: null,
        lines: [{ partId: gp160, quantity: '1', unitCost: '40' }],
      }),
      201,
      receiptSchema,
    )
    expect((await call('DELETE', `/api/inventory/receipts/${draft.id}`)).status).toBe(204)
    expect((await call('DELETE', `/api/inventory/receipts/${receiptId}`)).status).toBe(409)
  })

  it('búsqueda por folio, proveedor o factura', async () => {
    const byInvoice = await json(await call('GET', '/api/inventory/receipts?q=a-1234'), 200, receiptListSchema)
    expect(byInvoice.items).toHaveLength(1)
    const bySupplier = await json(await call('GET', '/api/inventory/receipts?q=piston'), 200, receiptListSchema)
    expect(bySupplier.items[0]?.supplier.name).toBe('Refaccionaria El Pistón')
    expect((await call('GET', '/api/inventory/receipts', undefined, mechanicCookie)).status).toBe(403)
  })
})

describe('ajustes', () => {
  it('solo Administrador; puede dejar la existencia negativa; el saldo cuadra con el libro', async () => {
    const body = { direction: 'out', quantity: '6', reason: 'damaged', note: 'Se rompieron al acomodar' }
    expect((await call('POST', `/api/inventory/parts/${gp153}/adjustments`, body, receptionCookie)).status).toBe(403)
    const part = await json(await call('POST', `/api/inventory/parts/${gp153}/adjustments`, body), 201, partSchema)
    expect(part.stock).toBe('-2.000')
    const [last] = (await json(await call('GET', `/api/inventory/parts/${gp153}/movements`), 200, stockMovementListSchema)).items
    expect(last).toMatchObject({ type: 'adjustment', quantity: '-6.000', reason: 'damaged', unitCost: '45.0000' })
    expect(await env.inventory.unbalancedParts({ workshopId: DEFAULT_WORKSHOP_ID })).toEqual([])
  })
})

describe('servicios', () => {
  it('folio automático; precio fijo o por horas; el mecánico no tiene acceso', async () => {
    const base = { code: null, name: 'Alineación', categoryId: null, laborMode: 'fixed', price: '450', hours: null, satProductKey: null, satUnitKey: null, notes: null }
    const fixed = await json(await call('POST', '/api/services', base, receptionCookie), 201, serviceSchema)
    expect(fixed).toMatchObject({ code: 'S-0001', price: '450.00', hours: null, satUnitKey: 'E48' })
    const hourly = await json(await call('POST', '/api/services', { ...base, name: 'Cambio de clutch', laborMode: 'hourly', price: null, hours: '4' }), 201, serviceSchema)
    expect(hourly).toMatchObject({ code: 'S-0002', price: null, hours: '4.00' })
    expect((await call('GET', `/api/services/${fixed.id}`, undefined, mechanicCookie)).status).toBe(403)
    expect((await call('GET', '/api/inventory/price-lists', undefined, mechanicCookie)).status).toBe(403)
    expect((await call('POST', '/api/services', base, mechanicCookie)).status).toBe(403)
    expect((await call('POST', '/api/services', { ...base, code: 'S-0001' })).status).toBe(409)
  })
})

describe('partidas ligadas al catálogo', () => {
  let orderId: string

  beforeAll(async () => {
    const customer = await json(
      await call('POST', '/api/customers', { name: 'Flotilla Uno', phone: '5511112222', email: null, rfc: null, address: null, notes: null }),
      201,
      customerSchema,
    )
    const vehicle = await json(
      await call('POST', '/api/vehicles', { customerId: customer.id, plates: 'INV123A', vin: null, make: 'Nissan', model: 'Tsuru', year: 2010, color: null, engine: null, notes: null }),
      201,
      vehicleSchema,
    )
    const order = await json(
      await call('POST', '/api/orders', {
        vehicle: { mode: 'existing', id: vehicle.id },
        mileage: '120000',
        fuelLevel: null,
        reason: null,
        belongings: [],
        otherBelongings: null,
        damageNotes: null,
      }),
      201,
      orderSchema,
    )
    orderId = order.id
  })

  const item = (extra: object) => ({ kind: 'part', laborMode: null, description: 'Filtro', quantity: '1', unitPrice: '63', discountPercent: '0', ...extra })

  it('la refacción debe existir y estar activa', async () => {
    const missing = await call('POST', `/api/orders/${orderId}/items`, item({ partId: '11111111-1111-4111-8111-111111111111' }))
    expect(missing.status).toBe(400)
    expect(((await missing.json()) as { fields: unknown }).fields).toEqual({ partId: ['Refacción no encontrada'] })

    const detail = await json(await call('POST', `/api/orders/${orderId}/items`, item({ partId: gp153 })), 201, orderDetailSchema)
    expect(detail.quote.items[0]).toMatchObject({ partId: gp153, unitPrice: '63.00' })

    const inactive = await env.createPart(adminCookie, { name: 'Descontinuada', active: false })
    const res = await call('POST', `/api/orders/${orderId}/items`, item({ partId: inactive }))
    expect(((await res.json()) as { fields: unknown }).fields).toEqual({ partId: ['La refacción está inactiva'] })
  })

  it('cliente con lista de precios: debe existir', async () => {
    const bad = await call('POST', '/api/customers', {
      name: 'Otro',
      phone: '5511113333',
      email: null,
      rfc: null,
      address: null,
      notes: null,
      priceListId: '11111111-1111-4111-8111-111111111111',
    })
    expect(bad.status).toBe(400)
    const [, mayoreo] = await json(await call('GET', '/api/inventory/price-lists'), 200, priceListSchema.array())
    const ok = await json(
      await call('POST', '/api/customers', { name: 'Otro', phone: '5511113333', email: null, rfc: null, address: null, notes: null, priceListId: mayoreo!.id }),
      201,
      customerSchema,
    )
    expect(ok.priceListId).toBe(mayoreo!.id)
  })
})

describe('catálogo de vehículos y aplicaciones', () => {
  let tsuruId: string
  let vehicleId: string

  it('el vehículo se liga a marca y modelo del catálogo sin importar mayúsculas', async () => {
    const customer = await json(
      await call('POST', '/api/customers', { name: 'Dueño Tsuru', phone: '5511114444', email: null, rfc: null, address: null, notes: null }),
      201,
      customerSchema,
    )
    const base = { customerId: customer.id, vin: null, year: 2012, color: null, engine: null, notes: null }
    const a = await json(await call('POST', '/api/vehicles', { ...base, plates: 'TSU001A', make: 'nissan', model: 'TSURU' }), 201, vehicleSchema)
    const b = await json(await call('POST', '/api/vehicles', { ...base, plates: 'TSU002A', make: 'Nissan', model: 'Tsuru' }), 201, vehicleSchema)
    expect(b.modelId).toBe(a.modelId)
    // Ambos usan el nombre guardado en el catálogo, aunque se escribió distinto.
    expect([b.make, b.model]).toEqual([a.make, a.model])
    expect(a.make.toLowerCase()).toBe('nissan')
    tsuruId = a.modelId
    vehicleId = b.id
    const models = await json(await call('GET', `/api/vehicles/models?makeId=${a.makeId}`), 200, vehicleModelSchema.array())
    expect(models.map((m) => m.name)).toContain(a.model)
  })

  it('aplicaciones por rango de años; el carro ve las capturadas y sus equivalentes', async () => {
    const res = await call('PUT', `/api/inventory/parts/${gp153}/applications`, {
      applications: [{ modelId: tsuruId, yearFrom: '1992', yearTo: '2017', note: 'Motor 1.6' }],
    })
    const apps = await json(res, 200, partApplicationSchema.array())
    expect(apps.map(applicationLabel)).toEqual(['Nissan Tsuru 1992–2017'])

    const bad = await call('PUT', `/api/inventory/parts/${gp153}/applications`, {
      applications: [{ modelId: tsuruId, yearFrom: '2017', yearTo: '1992', note: null }],
    })
    expect(bad.status).toBe(400)

    const parts = await json(await call('GET', `/api/inventory/parts/for-vehicle?vehicleId=${vehicleId}`), 200, vehiclePartSchema.array())
    expect(parts[0]).toMatchObject({ partNumber: 'GP-153', fit: 'application', note: 'Motor 1.6' })
    expect(parts.filter((p) => p.fit === 'equivalent').map((p) => p.partNumber).sort()).toEqual(['15208-65F0E', 'PH-2870'])

    // Fuera del rango de años no aparece.
    await call('PUT', `/api/inventory/parts/${gp153}/applications`, { applications: [{ modelId: tsuruId, yearFrom: '2015', yearTo: null, note: null }] })
    expect(await json(await call('GET', `/api/inventory/parts/for-vehicle?vehicleId=${vehicleId}`), 200, vehiclePartSchema.array())).toEqual([])
  })
})

describe('ligar de forma intuitiva', () => {
  let versaModelId: string
  let versaVehicleId: string
  let balata: string
  let balataAlt: string

  beforeAll(async () => {
    const customer = await json(
      await call('POST', '/api/customers', { name: 'Dueño Versa', phone: '5511115555', email: null, rfc: null, address: null, notes: null }),
      201,
      customerSchema,
    )
    const v = await json(
      await call('POST', '/api/vehicles', { customerId: customer.id, plates: 'VER001A', vin: null, make: 'Nissan', model: 'Versa', year: 2019, color: null, engine: null, notes: null }),
      201,
      vehicleSchema,
    )
    versaModelId = v.modelId
    versaVehicleId = v.id
    balata = await env.createPart(adminCookie, { name: 'Balata delantera', partNumber: 'BD-100', brandId: gonher, categoryId: filters })
    balataAlt = await env.createPart(adminCookie, { name: 'Balata delantera', partNumber: 'XB-9', brandId: fram })
  })

  it('ligar equivalentes en lote y desligar', async () => {
    expect((await call('POST', '/api/inventory/parts/equivalents', { partIds: [balata, balataAlt] })).status).toBe(204)
    const eq = await json(await call('GET', `/api/inventory/parts/${balataAlt}/equivalents`), 200, partSummarySchema.array())
    expect(eq.map((p) => p.partNumber)).toEqual(['BD-100'])
    // Al dar de alta otra con el mismo número, se puede preguntar si es equivalente.
    const same = await json(await call('GET', '/api/inventory/parts/by-number?number=bd100'), 200, partSummarySchema.array())
    expect(same.map((p) => p.id).sort()).toEqual([balata, balataAlt].sort())
    expect((await call('DELETE', `/api/inventory/parts/${balataAlt}/equivalents/${balata}`)).status).toBe(204)
    expect(await json(await call('GET', `/api/inventory/parts/${balataAlt}/equivalents`), 200, partSummarySchema.array())).toEqual([])
  })

  it('aplicación suelta (desde la orden) y la búsqueda marca lo que le queda', async () => {
    const apps = await json(
      await call('POST', `/api/inventory/parts/${balata}/applications`, { modelId: versaModelId, yearFrom: '2015', yearTo: '2020', note: null }),
      201,
      partApplicationSchema.array(),
    )
    expect(apps).toHaveLength(1)
    const list = await json(await call('GET', `/api/inventory/parts?q=balata&vehicleId=${versaVehicleId}`), 200, partListSchema)
    expect(list.items.map((p) => [p.partNumber, p.fits])).toEqual([
      ['BD-100', true],
      ['XB-9', false],
    ])
    // Consulta de mostrador por modelo, año y categoría.
    const byModel = await json(
      await call('GET', `/api/inventory/parts/for-vehicle?modelId=${versaModelId}&year=2018&categoryId=${filters}`),
      200,
      vehiclePartSchema.array(),
    )
    expect(byModel.map((p) => p.partNumber)).toEqual(['BD-100'])
    expect((await call('DELETE', `/api/inventory/parts/${balata}/applications/${apps[0]!.id}`)).status).toBe(200)
  })

  it('importar aplicaciones y equivalencias desde CSV', async () => {
    const res = await json(
      await call('POST', '/api/inventory/parts/import/applications', {
        rows: [
          { part: 'BD-100', make: 'nissan', model: 'versa', yearFrom: '2015', yearTo: '2020', note: '' },
          { part: 'NO-EXISTE', make: 'Nissan', model: 'Versa', yearFrom: null, yearTo: null, note: null },
        ],
      }),
      200,
      importResultSchema,
    )
    expect(res).toEqual({ imported: 1, errors: [{ row: 2, message: 'No existe la refacción "NO-EXISTE"' }] })
    const eq = await json(await call('POST', '/api/inventory/parts/import/equivalences', { rows: [{ a: 'BD-100', b: 'xb9' }] }), 200, importResultSchema)
    expect(eq).toEqual({ imported: 1, errors: [] })
  })
})

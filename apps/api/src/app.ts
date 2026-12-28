import { type Db, type DbConn, sql } from '@erp/db'
import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { BusinessError } from './lib/errors.ts'
import { type AppEnv, loadSession } from './middleware/auth.ts'
import { createAuditRepo } from './modules/audit/repo.ts'
import { createAuditService } from './modules/audit/service.ts'
import { customersRoutes } from './modules/customers/routes.ts'
import { createCustomersRepo } from './modules/customers/repo.ts'
import { createCustomersService } from './modules/customers/service.ts'
import type { AiClient } from './modules/ai/client.ts'
import { createAiService } from './modules/ai/service.ts'
import { createExpensesRepo } from './modules/expenses/repo.ts'
import { expensesRoutes } from './modules/expenses/routes.ts'
import { createExpensesService, type ExpensesUnit } from './modules/expenses/service.ts'
import { createInventoryRepo } from './modules/inventory/repo.ts'
import { inventoryRoutes } from './modules/inventory/routes.ts'
import { createInventoryService, createOrderStock, createSupplierReturnStock, type InventoryTx, type InventoryUnit } from './modules/inventory/service.ts'
import { createSuppliersRepo } from './modules/suppliers/repo.ts'
import { suppliersRoutes } from './modules/suppliers/routes.ts'
import { createSuppliersService, type SuppliersUnit } from './modules/suppliers/service.ts'
import { createServicesRepo } from './modules/services/repo.ts'
import { servicesRoutes } from './modules/services/routes.ts'
import { createServicesService } from './modules/services/service.ts'
import { createVehiclesRepo } from './modules/vehicles/repo.ts'
import { vehiclesRoutes } from './modules/vehicles/routes.ts'
import { createVehiclesService } from './modules/vehicles/service.ts'
import { createOrdersRepo } from './modules/orders/repo.ts'
import { createPartRequestsRepo } from './modules/orders/part-requests-repo.ts'
import { createPartRequestCapture } from './modules/orders/parts.ts'
import type { PhotoStorage } from './modules/orders/photo-storage.ts'
import { createWorkRepo } from './modules/orders/work-repo.ts'
import { ordersRoutes, workRoutes } from './modules/orders/routes.ts'
import { createOrderBilling, createOrdersService } from './modules/orders/service.ts'
import { createPaymentsRepo } from './modules/payments/repo.ts'
import { paymentsRoutes } from './modules/payments/routes.ts'
import { createOrderPayments, createPaymentsService, type PaymentsUnit } from './modules/payments/service.ts'
import { createWorkshopsRepo } from './modules/workshops/repo.ts'
import { workshopRoutes } from './modules/workshops/routes.ts'
import { createWorkshopsService } from './modules/workshops/service.ts'
import { healthRoutes } from './modules/health/routes.ts'
import type { Auth } from './modules/users/auth.ts'
import { createUsersRepo } from './modules/users/repo.ts'
import { usersRoutes } from './modules/users/routes.ts'
import { createUsersService } from './modules/users/service.ts'

export type AppDeps = {
  db: Db
  auth: Auth
  version: string
  logRequests?: boolean
  /** Modelo de IA (Anthropic o respuestas grabadas); null = sin IA, el ERP funciona sin propuestas. */
  ai?: AiClient | null
  /** Dónde se guardan las fotos de las órdenes; null = sin configurar (responde 503). */
  photos?: PhotoStorage | null
}

type UsersService = ReturnType<typeof createUsersService>

/**
 * Servicios de clientes, vehículos, órdenes, almacén y bitácora sobre una
 * conexión (la base o una transacción). Usuarios no participa en transacciones: solo se leen nombres.
 */
function orderUnit(conn: DbConn, users: UsersService, priceLists: PriceListsLookup) {
  const customers = createCustomersService({ repo: createCustomersRepo(conn), priceLists })
  const vehicles = createVehiclesService({ repo: createVehiclesRepo(conn), customers })
  const audit = createAuditService({ repo: createAuditRepo(conn), users })
  const stock = createOrderStock(createInventoryRepo(conn))
  const payments = createOrderPayments(createPaymentsRepo(conn))
  return { customers, vehicles, audit, stock, payments, repo: createOrdersRepo(conn), requests: createPartRequestsRepo(conn), work: createWorkRepo(conn) }
}

type PriceListsLookup = Parameters<typeof createCustomersService>[0]['priceLists']

/** Refacciones e inventario sobre una conexión: el cambio y su bitácora en la misma transacción. */
function inventoryUnit(conn: DbConn, users: UsersService): InventoryUnit {
  return { repo: createInventoryRepo(conn), audit: createAuditService({ repo: createAuditRepo(conn), users }) }
}

/** Además recibe las piezas pedidas para las órdenes al aplicar o cancelar una entrada. */
function inventoryTx(conn: DbConn, users: UsersService): InventoryTx {
  const unit = inventoryUnit(conn, users)
  return { ...unit, partRequests: createPartRequestCapture({ requests: createPartRequestsRepo(conn), audit: unit.audit }) }
}

/** Gastos sobre una conexión: el gasto y su bitácora en la misma transacción. */
function expensesUnit(conn: DbConn, users: UsersService): ExpensesUnit {
  return { repo: createExpensesRepo(conn), audit: createAuditService({ repo: createAuditRepo(conn), users }) }
}

/**
 * Proveedores, pagos y notas de crédito sobre una conexión: el pago o la nota,
 * su bitácora y las piezas devueltas al almacén en la misma transacción.
 */
function suppliersUnit(conn: DbConn, users: UsersService): SuppliersUnit {
  return {
    repo: createSuppliersRepo(conn),
    audit: createAuditService({ repo: createAuditRepo(conn), users }),
    returns: createSupplierReturnStock(createInventoryRepo(conn)),
  }
}

/** Cobros sobre una conexión: el cobro, su bitácora y el bloqueo de la orden en la misma transacción. */
function paymentsUnit(conn: DbConn, users: UsersService): PaymentsUnit {
  return {
    repo: createPaymentsRepo(conn),
    audit: createAuditService({ repo: createAuditRepo(conn), users }),
    orders: createOrderBilling(createOrdersRepo(conn)),
  }
}

/** Construye la app a partir de sus dependencias (BD y auth), para poder testearla. */
export function createApp({ db, auth, version, logRequests, ai = null, photos = null }: AppDeps) {
  const users = createUsersService({ auth, repo: createUsersRepo(db) })
  const workshops = createWorkshopsService({ repo: createWorkshopsRepo(db) })
  // `vehicles` y `orders` se crean después (dependen de clientes, que usa las
  // listas de precios): el inventario los consulta solo al atender peticiones.
  const inventory = createInventoryService({
    ...inventoryUnit(db, users),
    users,
    vehicles: {
      vehicle: (actor, id) => vehicles.get(actor, id),
      models: (actor, ids) => vehicles.listModels(actor, { ids }),
      resolveModel: async (actor, make, model) => (await vehicles.resolveModel(actor, { make, model })).model,
    },
    orders: {
      numbers: (actor, ids) => orders.numbers(actor, ids),
      usageForModel: (actor, modelId) => orders.usageForModel(actor, modelId),
    },
    suppliers: {
      get: (actor, id) => suppliers.lookup(actor, id),
      names: (actor, ids) => suppliers.names(actor, ids),
      searchIds: (actor, q) => suppliers.searchIds(actor, q),
      byRfc: async (actor, rfc) => {
        const s = await suppliers.findByRfc(actor, rfc)
        return s && { id: s.id, name: s.name, active: s.active, creditDays: s.creditDays }
      },
      paidFor: (actor, receiptId) => suppliers.paidFor(actor, 'receipt', receiptId),
    },
    ai: createAiService({ client: ai }),
    inTransaction: (fn) => db.transaction((tx) => fn(inventoryTx(tx, users))),
  })
  const suppliers = createSuppliersService({
    ...suppliersUnit(db, users),
    users,
    documents: {
      // Lo que se debe: entradas (inventario) y gastos (gastos) a crédito.
      async creditDocuments(actor, { supplierId, refs }) {
        const ids = (kind: 'receipt' | 'expense') => refs?.filter((r) => r.kind === kind).map((r) => r.id)
        const [receiptIds, expenseIds] = [ids('receipt'), ids('expense')]
        const [receipts, credit] = await Promise.all([
          receiptIds?.length === 0 ? [] : inventory.creditReceipts(actor, { supplierId, ids: receiptIds }),
          expenseIds?.length === 0 ? [] : expenses.creditExpenses(actor, { supplierId, ids: expenseIds }),
        ])
        return [
          ...receipts.map((r) => ({
            kind: 'receipt' as const,
            documentId: r.receiptId,
            documentNumber: r.receiptNumber,
            supplierId: r.supplierId,
            supplierInvoice: r.supplierInvoice,
            date: r.receivedOn,
            dueOn: r.dueOn,
            total: r.total,
          })),
          ...credit.map((e) => ({
            kind: 'expense' as const,
            documentId: e.expenseId,
            documentNumber: e.expenseNumber,
            supplierId: e.supplierId,
            supplierInvoice: e.supplierInvoice,
            date: e.spentOn,
            dueOn: e.dueOn,
            total: e.total,
          })),
        ]
      },
    },
    purchases: {
      receiptsByCfdiUuids: (actor, uuids) => inventory.receiptsByCfdiUuids(actor, uuids),
      async expensesByCfdiUuids(actor, uuids) {
        const found = await Promise.all([...new Set(uuids)].map((u) => expenses.byCfdiUuid(actor, u)))
        return found.filter((e) => e !== null)
      },
      proposeReturns: (actor, input) => inventory.proposeReturns(actor, input),
      parts: (actor, ids) => inventory.getPartSummaries(actor, ids),
      receiptNumbers: (actor, ids) => inventory.receiptNumbers(actor, ids),
    },
    inTransaction: (fn) => db.transaction((tx) => fn(suppliersUnit(tx, users))),
  })
  const expenses = createExpensesService({
    ...expensesUnit(db, users),
    users,
    suppliers: {
      get: (actor, id) => suppliers.lookup(actor, id),
      names: (actor, ids) => suppliers.names(actor, ids),
      paidFor: (actor, expenseId) => suppliers.paidFor(actor, 'expense', expenseId),
    },
    inTransaction: (fn) => db.transaction((tx) => fn(expensesUnit(tx, users))),
  })
  const services = createServicesService({
    repo: createServicesRepo(db),
    inTransaction: (fn) => db.transaction((tx) => fn(createServicesRepo(tx))),
  })
  const priceLists: PriceListsLookup = (actor) => inventory.listPriceLists(actor)
  const unit = orderUnit(db, users, priceLists)
  const { customers, vehicles } = unit
  const orders = createOrdersService({
    ...unit,
    users,
    workshops,
    catalog: {
      parts: (actor, ids) => inventory.getPartSummaries(actor, ids),
      services: (actor, ids) => services.getMany(actor, ids),
      package: (actor, id) => services.getPackage(actor, id),
    },
    suppliers: { contacts: (actor, ids) => suppliers.contacts(actor, ids) },
    photos,
    inTransaction: (fn) => db.transaction((tx) => fn(orderUnit(tx, users, priceLists))),
  })
  const payments = createPaymentsService({
    ...paymentsUnit(db, users),
    users,
    customers,
    inTransaction: (fn) => db.transaction((tx) => fn(paymentsUnit(tx, users))),
  })

  const app = new Hono<AppEnv>().basePath('/api')

  if (logRequests) app.use(logger())
  app.use(secureHeaders())

  app.route(
    '/health',
    healthRoutes({
      version,
      pingDb: async () => {
        await db.execute(sql`select 1`)
      },
    }),
  )

  // Los endpoints de administración de Better Auth no filtran por taller;
  // la gestión de usuarios pasa siempre por el módulo `usuarios`.
  app.all('/auth/admin/*', (c) => c.json({ error: 'No encontrado' }, 404))
  app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))

  app.use(loadSession(auth))
  app.route('/users', usersRoutes(users))
  app.route('/customers', customersRoutes(customers))
  app.route('/vehicles', vehiclesRoutes(vehicles))
  app.route('/orders', ordersRoutes(orders))
  app.route('/work', workRoutes(orders))
  app.route('/workshop', workshopRoutes(workshops))
  app.route('/inventory', inventoryRoutes(inventory))
  app.route('/services', servicesRoutes(services))
  app.route('/suppliers', suppliersRoutes(suppliers))
  app.route('/expenses', expensesRoutes(expenses))
  app.route('/payments', paymentsRoutes(payments))

  app.notFound((c) => c.json({ error: 'No encontrado' }, 404))
  app.onError((err, c) => {
    if (err instanceof BusinessError) {
      return c.json(err.fields ? { error: err.message, fields: err.fields } : { error: err.message }, err.status)
    }
    console.error(err)
    return c.json({ error: 'Error interno' }, 500)
  })

  return { app, users, inventory }
}

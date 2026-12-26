import { createApplications } from './applications.ts'
import { createCatalogs } from './catalogs.ts'
import { createInventoryContext } from './context.ts'
import { createParts } from './parts.ts'
import { createPurchaseAi } from './purchase-ai.ts'
import { createReceipts } from './receipts.ts'
import { createReturns } from './returns.ts'
import type { PartUsage } from '@erp/shared'
import type { SessionUser } from '../../middleware/auth.ts'
import type { AiService } from '../ai/service.ts'
import type { AuditService } from '../audit/service.ts'
import type { UsersService } from '../users/service.ts'
import type { InventoryRepo } from './repo.ts'

export { PART_AUDIT_ENTITY, RECEIPT_AUDIT_ENTITY } from './helpers.ts'
export { createOrderStock, fromThousandths, type OrderStock, type OrderStockMove, toThousandths } from './order-stock.ts'
export { createSupplierReturnStock, type SupplierReturnMove, type SupplierReturnStock } from './supplier-returns.ts'

/** Servicios ligados a una misma conexión: el cambio y su bitácora se guardan juntos. */
export type InventoryUnit = { repo: InventoryRepo; audit: AuditService }

/** Piezas pedidas para las órdenes (módulo `orders`): se reciben con la entrada que las trae. */
export type PartRequestCapture = {
  receiptApplied: (
    actor: SessionUser,
    receipt: { id: string; supplierId: string; lines: { partId: string; quantity: string; unitCost: string }[] },
  ) => Promise<void>
  receiptCancelled: (actor: SessionUser, receiptId: string) => Promise<void>
}
export type InventoryTx = InventoryUnit & { partRequests: PartRequestCapture }

/** Catálogo de vehículos (módulo `vehicles`), para las aplicaciones. */
export type VehicleCatalog = {
  vehicle: (actor: SessionUser, id: string) => Promise<{ modelId: string; year: number | null }>
  models: (actor: SessionUser, ids: string[]) => Promise<{ id: string; makeName: string; name: string }[]>
  /** Liga marca y modelo escritos al catálogo (o los da de alta). */
  resolveModel: (actor: SessionUser, make: string, model: string) => Promise<{ id: string }>
}

/** Lo que el inventario consulta de las órdenes (módulo `orders`). */
export type OrderLookup = {
  /** Folios de las órdenes, para mostrar las salidas en los movimientos. */
  numbers: (actor: SessionUser, ids: string[]) => Promise<{ id: string; number: number }[]>
  /** Refacciones que salieron en órdenes terminadas de vehículos del modelo. */
  usageForModel: (actor: SessionUser, modelId: string) => Promise<({ partId: string } & PartUsage)[]>
}

/** Lo que el inventario consulta de los proveedores (módulo `suppliers`). */
export type SupplierLookup = {
  get: (actor: SessionUser, id: string) => Promise<{ id: string; name: string; active: boolean } | null>
  names: (actor: SessionUser, ids: string[]) => Promise<{ id: string; name: string }[]>
  searchIds: (actor: SessionUser, q: string) => Promise<string[]>
  byRfc: (actor: SessionUser, rfc: string) => Promise<{ id: string; name: string; active: boolean; creditDays: number } | null>
  /** Lo abonado a la entrada en pagos y notas de crédito vigentes ("0.00" si nada). */
  paidFor: (actor: SessionUser, receiptId: string) => Promise<string>
}

/** Factura por pagar: entrada a crédito aplicada, con lo que se debe pagar por ella. */
export type CreditReceipt = {
  receiptId: string
  receiptNumber: number
  supplierId: string
  supplierInvoice: string | null
  receivedOn: string
  dueOn: string
  total: string
}

export type InventoryDeps = InventoryUnit & {
  users: Pick<UsersService, 'getNames'>
  vehicles: VehicleCatalog
  orders: OrderLookup
  suppliers: SupplierLookup
  /** Lectura de facturas y propuestas (módulo `ai`). */
  ai: Pick<AiService, 'readInvoicePdf' | 'proposeLines' | 'matchReturns'>
  inTransaction: <T>(fn: (unit: InventoryTx) => Promise<T>) => Promise<T>
}

/**
 * Inventario: catálogos, refacciones, aplicaciones y equivalencias, entradas.
 * Cada parte vive en su archivo y comparte las consultas de `context.ts`; aquí
 * solo se juntan en un servicio.
 */
export function createInventoryService(deps: InventoryDeps) {
  const ctx = createInventoryContext(deps)
  return {
    ...createCatalogs(ctx),
    ...createParts(ctx),
    ...createApplications(ctx),
    ...createReceipts(ctx),
    ...createPurchaseAi(ctx),
    ...createReturns(ctx),
  }
}

export type InventoryService = ReturnType<typeof createInventoryService>

import type { Role } from './users.ts'

/*
 * Quién puede hacer qué. Es la única lista de roles del sistema: la usan la API
 * para rechazar, y la pantalla para el menú, las rutas y los botones.
 */

/** Mostrador: todos menos el mecánico, que solo entra a su propia vista. */
const COUNTER = ['admin', 'reception', 'cashier'] as const
const PAYERS = ['admin', 'cashier'] as const
const ADMIN = ['admin'] as const

export const PERMISSIONS = {
  'customers.edit': COUNTER,
  'customers.import': ADMIN,
  'vehicles.edit': COUNTER,
  'vehicles.import': ADMIN,
  'services.edit': COUNTER,

  'orders.use': COUNTER,
  /** Abrir de nuevo una orden entregada o cancelada. */
  'orders.reopen': ADMIN,
  'orders.deliverWithBalance': ADMIN,
  /** Respetar el precio de una pieza que costó más, o mandarla a autorizar otra vez. */
  'orders.decidePrice': ADMIN,
  /** Soltar un pendiente que tomó otra persona. */
  'orders.releaseAny': ADMIN,
  /** Borrar fotos que tomó otra persona. */
  'orders.deletePhotos': ADMIN,
  /** Vista del mecánico (`/work`). */
  'work.use': ['mechanic'],

  /** Costos y precios; el mecánico solo ve existencia y ubicación. */
  'prices.see': COUNTER,
  'inventory.edit': COUNTER,
  /** Ajustes, cancelar entradas, listas de precios y prioridad de marcas. */
  'inventory.manage': ADMIN,

  'payments.collect': COUNTER,
  'payments.cancel': ADMIN,

  'invoices.issue': COUNTER,
  /** Cancelar una factura ante el SAT. */
  'invoices.cancel': ADMIN,

  'suppliers.use': COUNTER,
  /** Ver lo que se debe, pagar y registrar notas de crédito. */
  'suppliers.pay': PAYERS,
  /** Cancelar pagos y notas de crédito. */
  'suppliers.cancel': ADMIN,
  'expenses.use': COUNTER,
  'expenses.cancel': ADMIN,

  'users.manage': ADMIN,
  'workshop.manage': ADMIN,
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

export const can = (role: Role, permission: Permission) => (PERMISSIONS[permission] as readonly Role[]).includes(role)

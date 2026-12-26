import type { Role } from '@erp/shared'

/**
 * Debe coincidir con `counter` en apps/api/src/modules/orders/routes.ts.
 * El mecánico no entra aquí: tiene su propia vista en `/work`.
 */
export const ORDER_ROLES: Role[] = ['admin', 'reception', 'cashier']
export const canUseOrders = (role: Role) => ORDER_ROLES.includes(role)

/** Vista del mecánico (`/work`). Debe coincidir con `workRoutes` en la API. */
export const WORK_ROLES: Role[] = ['mechanic']

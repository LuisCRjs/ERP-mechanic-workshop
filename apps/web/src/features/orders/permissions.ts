import type { Role } from '@erp/shared'

/**
 * Debe coincidir con `counter` en apps/api/src/modules/orders/routes.ts.
 * El mecánico no tiene acceso: tendrá su propia vista más adelante.
 */
export const ORDER_ROLES: Role[] = ['admin', 'reception', 'cashier']
export const canUseOrders = (role: Role) => ORDER_ROLES.includes(role)

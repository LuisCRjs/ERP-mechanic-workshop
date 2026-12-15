import type { Role } from '@erp/shared'

/** Debe coincidir con `puedeEditar` en apps/api/src/modules/clientes/routes.ts. */
export const CUSTOMER_EDITOR_ROLES: Role[] = ['admin', 'reception', 'cashier']
export const canEditCustomers = (role: Role) => CUSTOMER_EDITOR_ROLES.includes(role)

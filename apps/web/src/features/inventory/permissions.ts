import type { Role } from '@erp/shared'

/** Deben coincidir con apps/api/src/modules/inventory/routes.ts. */
export const INVENTORY_EDITOR_ROLES: Role[] = ['admin', 'reception', 'cashier']
export const canEditInventory = (role: Role) => INVENTORY_EDITOR_ROLES.includes(role)
export { canManageInventory, canSeePrices } from '@erp/shared'

import type { Role } from '@erp/shared'

/** Debe coincidir con `canEdit` en apps/api/src/modules/vehicles/routes.ts. */
export const VEHICLE_EDITOR_ROLES: Role[] = ['admin', 'reception', 'cashier']
export const canEditVehicles = (role: Role) => VEHICLE_EDITOR_ROLES.includes(role)

import type { Rol } from '@erp/shared'

/** Debe coincidir con `puedeEditar` en apps/api/src/modules/clientes/routes.ts. */
export const ROLES_EDITAN_CLIENTES: Rol[] = ['admin', 'recepcion', 'caja']
export const puedeEditarClientes = (rol: Rol) => ROLES_EDITAN_CLIENTES.includes(rol)

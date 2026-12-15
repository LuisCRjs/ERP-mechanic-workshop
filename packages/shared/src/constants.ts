/**
 * Mientras el sistema atiende a un solo taller, todas las filas de negocio
 * usan este taller_id. Cuando se vuelva multi-tenant, el taller vendrá de la
 * sesión del usuario en lugar de esta constante.
 */
export const DEFAULT_WORKSHOP_ID = '00000000-0000-4000-8000-000000000001'
export const DEFAULT_WORKSHOP_NAME = 'Taller Principal'

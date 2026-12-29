/** Pestañas del detalle de la orden. Van aparte para que la ruta no cargue toda la página al iniciar. */
export const ORDER_TABS = ['quote', 'work', 'payments', 'reception', 'history'] as const
export type OrderTab = (typeof ORDER_TABS)[number]

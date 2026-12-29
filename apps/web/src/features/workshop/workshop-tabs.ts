/** Pestañas de Taller. Van aparte para que la ruta no cargue toda la página al iniciar. */
export const WORKSHOP_TABS = ['details', 'accounts', 'appearance', 'import'] as const
export type WorkshopTab = (typeof WORKSHOP_TABS)[number]

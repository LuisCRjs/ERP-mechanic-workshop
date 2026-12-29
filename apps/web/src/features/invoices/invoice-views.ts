/** Pestañas de Facturas. Van aparte para que la ruta no cargue toda la página al iniciar. */
export const INVOICE_VIEWS = ['done', 'complements', 'to-invoice', 'public', 'notes'] as const
export type InvoiceView = (typeof INVOICE_VIEWS)[number]

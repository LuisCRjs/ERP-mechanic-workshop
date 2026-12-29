import type { CancelMotive, InvoicePaymentMethod, InvoiceReceiver, PaymentForm, SatProduct } from '@erp/shared'

/** Renglón listo para el CFDI: precios sin IVA, el descuento es de todo el renglón. */
export type ProviderLine = {
  description: string
  quantity: string
  unitPrice: string
  discount: string
  satProductKey: string
  satUnitKey: string
  unitName: string
}

export type ProviderDraft = {
  /** Id de la factura aquí, para encontrarla allá. */
  externalId: string
  series: string
  folio: number
  receiver: InvoiceReceiver
  paymentMethod: InvoicePaymentMethod
  paymentForm: PaymentForm
  lines: ProviderLine[]
}

export type ProviderInvoice = {
  id: string
  /** `draft` no tiene efectos fiscales; `pending` ya se mandó al SAT y falta la respuesta. */
  status: 'draft' | 'pending' | 'valid' | 'canceled' | 'failed'
  /** Se pidió cancelar y el cliente no ha contestado. */
  cancelRequested: boolean
  total: string
  uuid: string | null
  /** Hecha con la clave de pruebas. */
  test: boolean
}

/**
 * - `rejected`: contestó que no; nada cambió allá.
 * - `unknown`: sin respuesta o falla suya; pudo haberse hecho o no.
 */
export class ProviderError extends Error {
  readonly kind: 'rejected' | 'unknown'
  constructor(kind: 'rejected' | 'unknown', message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ProviderError'
    this.kind = kind
  }
}

/** Quien timbra ante el SAT. Solo `facturapi.ts` sabe cuál es; cambiarlo no toca el módulo. */
export type InvoicingProvider = {
  /** Borrador: calcula el total sin mandar nada al SAT. */
  createDraft: (draft: ProviderDraft) => Promise<ProviderInvoice>
  deleteDraft: (id: string) => Promise<void>
  stamp: (id: string) => Promise<ProviderInvoice>
  get: (id: string) => Promise<ProviderInvoice>
  /** Le pregunta al SAT cómo va (cancelaciones en espera). */
  refresh: (id: string) => Promise<ProviderInvoice>
  cancel: (id: string, motive: CancelMotive) => Promise<ProviderInvoice>
  xml: (id: string) => Promise<string>
  searchProducts: (q: string) => Promise<SatProduct[]>
}

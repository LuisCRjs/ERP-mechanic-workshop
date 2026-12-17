import { AI_CONFIDENCE, CFDI_TYPES, EXPENSE_CATEGORIES, PART_UNITS, PURCHASE_LINE_KINDS } from '@erp/shared'
import { z } from 'zod'

/*
 * Lo que el ERP le pide a un modelo de IA. Cualquier proveedor (Anthropic hoy)
 * se conecta implementando `AiClient`; el resto del sistema no sabe cuál es.
 */

/** Factura leída del PDF, tal como la devuelve el modelo (antes de validar). */
export const invoiceReadingSchema = z.object({
  type: z.enum(CFDI_TYPES),
  uuid: z.string().nullable(),
  invoice: z.string().nullable(),
  issuedOn: z.string().describe('AAAA-MM-DD'),
  issuer: z.object({ rfc: z.string(), name: z.string().nullable() }),
  receiverRfc: z.string().nullable(),
  total: z.number(),
  relatedUuids: z.string().array(),
  lines: z
    .object({
      code: z.string().nullable(),
      description: z.string(),
      quantity: z.number(),
      unitCost: z.number().describe('Por unidad, sin IVA, ya con descuento'),
      unit: z.string().nullable(),
      satUnitKey: z.string().nullable(),
      satProductKey: z.string().nullable(),
    })
    .array(),
})
export type InvoiceReading = z.infer<typeof invoiceReadingSchema>

/** Propuesta del modelo para un concepto (antes de aplicar los candados). */
export const lineProposalSchema = z.object({
  index: z.number().int(),
  kind: z.enum(PURCHASE_LINE_KINDS),
  name: z.string(),
  brand: z.string().nullable(),
  partNumber: z.string().nullable(),
  supplierCode: z.string().nullable(),
  category: z.string().nullable(),
  unit: z.enum(PART_UNITS).nullable(),
  expenseCategory: z.enum(EXPENSE_CATEGORIES).nullable(),
  applications: z
    .object({
      make: z.string(),
      model: z.string(),
      yearFrom: z.number().int().nullable(),
      yearTo: z.number().int().nullable(),
      engine: z.string().nullable(),
    })
    .array(),
  warnings: z.string().array(),
  confidence: z.enum(AI_CONFIDENCE),
})
export type LineProposal = z.infer<typeof lineProposalSchema>
export const lineProposalsSchema = z.object({ items: lineProposalSchema.array() })

export type ProposeLinesRequest = {
  issuer: { rfc: string; name: string | null }
  lines: { code: string | null; description: string; unit: string | null; satUnitKey: string | null; satProductKey: string | null }[]
  /** Categorías entre las que debe elegir. */
  categories: string[]
}

/** Propuesta del modelo para un concepto de una nota de crédito (antes de los candados). */
export const returnMatchSchema = z.object({
  index: z.number().int(),
  kind: z.enum(['return', 'discount']),
  /** Índice de la pieza de la entrada que se devuelve; null si es descuento. */
  candidate: z.number().int().nullable(),
  warnings: z.string().array(),
  confidence: z.enum(AI_CONFIDENCE),
})
export type ReturnMatch = z.infer<typeof returnMatchSchema>
export const returnMatchesSchema = z.object({ items: returnMatchSchema.array() })

export type MatchReturnsRequest = {
  /** Conceptos de la nota que el código no reconoció. */
  lines: { code: string | null; description: string; quantity: string }[]
  /** Piezas de las entradas relacionadas que se pueden devolver: el modelo solo elige de aquí. */
  candidates: { code: string; partNumber: string | null; name: string; available: string }[]
}

export type AiClient = {
  /** Lee el PDF de una factura de proveedor. */
  readInvoicePdf(pdf: Uint8Array): Promise<InvoiceReading>
  /** Propone qué es cada concepto (en el mismo orden). */
  proposeLines(request: ProposeLinesRequest): Promise<LineProposal[]>
  /** Para cada concepto de una nota de crédito: qué pieza de la entrada se devuelve, o si es descuento. */
  matchReturns(request: MatchReturnsRequest): Promise<ReturnMatch[]>
}

/** La IA no está disponible (sin clave, sin respuesta grabada, rechazo o error del proveedor). */
export class AiUnavailableError extends Error {}

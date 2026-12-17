import { z } from 'zod'
import { optionalText, queryBool } from './fields.ts'
import { cfdiUuidSchema } from './inventory.ts'
import { fromHundredths, moneySchema, stockQuantitySchema, toHundredths } from './money.ts'
import { payableKindSchema } from './suppliers.ts'

/*
 * Notas de crédito del proveedor (CFDI tipo E, módulo `suppliers`): restan lo
 * que se le debe. Se abonan a sus facturas (entradas o gastos a crédito) y lo
 * que no se abona queda a favor del taller para aplicarlo después. Cada
 * concepto es una devolución de piezas de una entrada (salen del almacén) o un
 * descuento o bonificación (solo dinero).
 */

export const CREDIT_NOTE_LINE_KINDS = ['return', 'discount'] as const
export const creditNoteLineKindSchema = z.enum(CREDIT_NOTE_LINE_KINDS)
export type CreditNoteLineKind = z.infer<typeof creditNoteLineKindSchema>
export const CREDIT_NOTE_LINE_KIND_LABELS: Record<CreditNoteLineKind, string> = {
  return: 'Devolución de piezas',
  discount: 'Descuento o bonificación',
}

/** Folio de la nota: `NC-000012`. */
export const formatCreditNoteNumber = (n: number) => `NC-${String(n).padStart(6, '0')}`
/** "NC-12", "nc000012" o "12" → 12. */
export function parseCreditNoteNumber(text: string): number | null {
  const m = /^(?:NC-?)?0*(\d{1,9})$/i.exec(text.trim())
  return m ? Number(m[1]) : null
}

const isMoney = (v: unknown) => moneySchema().safeParse(v).success
const hundredthsOf = (v: unknown) => (isMoney(v) ? toHundredths(moneySchema().parse(v)) : 0)

/** Abono a una factura; vacío o 0 = no se abona a esa (se ignora). */
const allocationInputSchema = z.object({
  kind: payableKindSchema,
  documentId: z.uuid(),
  amount: z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === 'string' && v.trim() === '' ? '0' : v))
    .pipe(moneySchema('Escribe el importe')),
})

export const creditNoteLineInputSchema = z.object({
  kind: creditNoteLineKindSchema,
  description: z.string().trim().min(1, 'Escribe el concepto').max(300, 'Máximo 300 caracteres'),
  /** Importe sin IVA que acredita el proveedor. */
  amount: moneySchema('Escribe el importe'),
  /** Devolución: la entrada de donde salió la pieza, la refacción y cuántas. */
  receiptId: z.uuid().nullable().optional(),
  partId: z.uuid().nullable().optional(),
  quantity: z.union([z.string(), z.number()]).nullable().optional(),
})
export type CreditNoteLineFormValues = z.input<typeof creditNoteLineInputSchema>

/** Concepto ya validado: la devolución trae entrada, refacción y cantidad; el descuento, nada de eso. */
export type CreditNoteLineInput =
  | { kind: 'return'; description: string; amount: string; receiptId: string; partId: string; quantity: string }
  | { kind: 'discount'; description: string; amount: string; receiptId: null; partId: null; quantity: null }

export const creditNoteInputSchema = z
  .object({
    supplierId: z.uuid('Elige el proveedor'),
    issuedOn: z.iso.date('Fecha inválida'),
    supplierInvoice: optionalText(60),
    cfdiUuid: cfdiUuidSchema.nullable().optional(),
    /** IVA de la nota; el total es subtotal (suma de conceptos) + IVA. */
    tax: moneySchema('Escribe el IVA (0 si no lleva)'),
    notes: optionalText(500),
    lines: creditNoteLineInputSchema.array().min(1, 'Agrega al menos un concepto').max(100, 'Máximo 100 conceptos'),
    /** A qué facturas se abona al registrarla (los renglones en 0 se ignoran); lo que no, queda a favor. */
    allocations: allocationInputSchema.array().max(200),
  })
  .superRefine((v, ctx) => {
    v.lines.forEach((l, i) => {
      if (l.kind !== 'return') return
      if (!l.receiptId) ctx.addIssue({ code: 'custom', path: ['lines', i, 'receiptId'], message: 'Elige la entrada' })
      if (!l.partId) ctx.addIssue({ code: 'custom', path: ['lines', i, 'partId'], message: 'Elige la refacción' })
      const q = stockQuantitySchema().safeParse(l.quantity ?? '')
      if (!q.success) ctx.addIssue({ code: 'custom', path: ['lines', i, 'quantity'], message: q.error.issues[0]?.message ?? 'Cantidad inválida' })
    })
    const subtotal = v.lines.reduce((s, l) => s + toHundredths(l.amount), 0)
    const total = subtotal + toHundredths(v.tax)
    if (total <= 0) ctx.addIssue({ code: 'custom', path: ['lines'], message: 'La nota no puede ser de $0' })
    const allocated = v.allocations.reduce((s, a) => s + toHundredths(a.amount), 0)
    if (allocated > total) {
      ctx.addIssue({ code: 'custom', path: ['allocations'], message: `Lo abonado pasa del total de la nota (${fromHundredths(total)})` })
    }
  })
  .transform((v) => ({
    ...v,
    lines: v.lines.map(
      (l): CreditNoteLineInput =>
        l.kind === 'return'
          ? { ...l, kind: 'return', receiptId: l.receiptId!, partId: l.partId!, quantity: stockQuantitySchema().parse(l.quantity) }
          : { ...l, kind: 'discount', receiptId: null, partId: null, quantity: null },
    ),
  }))
export type CreditNoteFormValues = z.input<typeof creditNoteInputSchema>
export type CreditNoteInput = z.output<typeof creditNoteInputSchema>

/** Subtotal y total de lo capturado en el formulario (lo inválido cuenta 0). */
export function creditNoteTotals(lines: { amount?: unknown }[], tax: unknown) {
  const subtotal = lines.reduce((s, l) => s + hundredthsOf(l.amount), 0)
  return { subtotal, total: subtotal + hundredthsOf(tax) }
}

/** Aplicar después el saldo a favor de una nota a facturas del proveedor. */
export const applyCreditNoteSchema = z.object({
  allocations: allocationInputSchema
    .array()
    .max(200)
    .refine((a) => a.some((x) => toHundredths(x.amount) > 0), 'Indica cuánto se abona al menos a una factura'),
})
export type ApplyCreditNoteFormValues = z.input<typeof applyCreditNoteSchema>
export type ApplyCreditNoteInput = z.output<typeof applyCreditNoteSchema>

export const cancelCreditNoteSchema = z.object({
  reason: z.string().trim().min(1, 'Escribe el motivo de la cancelación').max(300, 'Máximo 300 caracteres'),
})

export const creditNoteSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  supplier: z.object({ id: z.uuid(), name: z.string() }),
  issuedOn: z.string(),
  supplierInvoice: z.string().nullable(),
  /** Primer concepto (y cuántos más), para la lista. */
  description: z.string(),
  total: z.string(),
  /** Abonado a facturas. */
  applied: z.string(),
  /** Saldo a favor: total − abonado (0 si está cancelada). */
  available: z.string(),
  cancelled: z.boolean(),
})
export type CreditNoteSummary = z.infer<typeof creditNoteSummarySchema>

export const creditNoteSchema = creditNoteSummarySchema.extend({
  cfdiUuid: z.string().nullable(),
  notes: z.string().nullable(),
  subtotal: z.string(),
  tax: z.string(),
  lines: z
    .object({
      kind: creditNoteLineKindSchema,
      description: z.string(),
      amount: z.string(),
      part: z.object({ id: z.uuid(), code: z.string(), name: z.string() }).nullable(),
      receipt: z.object({ id: z.uuid(), number: z.number().int() }).nullable(),
      quantity: z.string().nullable(),
    })
    .array(),
  allocations: z
    .object({
      kind: payableKindSchema,
      documentId: z.uuid(),
      documentNumber: z.number().int(),
      amount: z.string(),
      createdBy: z.string(),
      createdAt: z.coerce.date(),
    })
    .array(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }),
  createdAt: z.coerce.date(),
  cancelReason: z.string().nullable(),
  cancelledAt: z.coerce.date().nullable(),
})
export type CreditNote = z.infer<typeof creditNoteSchema>

export const searchCreditNotesSchema = z.object({
  supplierId: z.uuid().optional().catch(undefined),
  /** Solo las que tienen saldo a favor. */
  open: queryBool,
})
export type SearchCreditNotesInput = z.output<typeof searchCreditNotesSchema>

// ── Lo que se puede devolver de una entrada ─────────────────────────────────

/** Refacción de una entrada aplicada: cuánto entró, cuánto ya se devolvió y a qué costo. */
export const returnableLineSchema = z.object({
  receiptId: z.uuid(),
  receiptNumber: z.number().int(),
  part: z.object({ id: z.uuid(), code: z.string(), name: z.string(), partNumber: z.string().nullable() }),
  received: z.string(),
  returned: z.string(),
  /** received − returned. */
  available: z.string(),
  unitCost: z.string(),
})
export type ReturnableLine = z.infer<typeof returnableLineSchema>

// ── Reconocer la nota desde su XML o PDF ────────────────────────────────────

export const creditNoteMatchInputSchema = z.object({
  issuerRfc: z.string().trim().toUpperCase().min(12).max(13),
  uuid: cfdiUuidSchema.nullable(),
  /** Folios fiscales de las facturas que relaciona la nota. */
  relatedUuids: cfdiUuidSchema.array().max(50),
  lines: z
    .object({
      code: z.string().trim().max(100).nullable(),
      description: z.string().trim().min(1).max(1000),
      quantity: z.string().max(20),
      unitCost: z.string().max(20),
    })
    .array()
    .min(1)
    .max(100),
})
export type CreditNoteMatchInput = z.output<typeof creditNoteMatchInputSchema>

export const RETURN_MATCHED_BY = ['supplier_code', 'part_number', 'ai'] as const

export const creditNoteMatchSchema = z.object({
  supplier: z.object({ id: z.uuid(), name: z.string(), active: z.boolean() }).nullable(),
  /** Nota vigente con el mismo folio fiscal. */
  duplicate: z.object({ id: z.uuid(), number: z.number().int() }).nullable(),
  /** Facturas que relaciona la nota y que están registradas (entradas y gastos, de contado o a crédito). */
  related: z.object({ kind: payableKindSchema, documentId: z.uuid(), documentNumber: z.number().int() }).array(),
  /** Lo que se puede devolver de las entradas relacionadas. */
  returnable: returnableLineSchema.array(),
  /** Por concepto, en orden: devolución de qué pieza o descuento, y cómo se reconoció. */
  lines: z
    .object({
      kind: creditNoteLineKindSchema,
      receiptId: z.uuid().nullable(),
      partId: z.uuid().nullable(),
      quantity: z.string().nullable(),
      matchedBy: z.enum(RETURN_MATCHED_BY).nullable(),
      warnings: z.string().array(),
    })
    .array(),
  /** La IA no pudo ayudar con los conceptos sin clave (sin configurar o falló): se capturan a mano. */
  aiUnavailable: z.boolean(),
})
export type CreditNoteMatch = z.infer<typeof creditNoteMatchSchema>

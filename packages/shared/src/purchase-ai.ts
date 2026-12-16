import { z } from 'zod'
import { expenseCategorySchema } from './expenses.ts'
import { partSummarySchema, partUnitSchema } from './inventory.ts'

/*
 * Captura de facturas de proveedor asistida por IA. El documento sale del XML
 * (leído en el navegador) o del PDF (leído por la IA en el servidor) con la
 * misma forma; luego la IA propone qué es cada concepto que no se reconoció.
 * La IA propone y el usuario confirma: nunca se guarda nada sin confirmar.
 */

/** `TipoDeComprobante` del CFDI: I factura, E nota de crédito, P pago, T traslado, N nómina. */
export const CFDI_TYPES = ['I', 'E', 'P', 'T', 'N'] as const
export const cfdiTypeSchema = z.enum(CFDI_TYPES)
export type CfdiType = z.infer<typeof cfdiTypeSchema>

export const purchaseLineSchema = z.object({
  /** `NoIdentificacion`: la clave o número de parte del proveedor. */
  code: z.string().nullable(),
  description: z.string(),
  /** Hasta 3 decimales, como las existencias. */
  quantity: z.string(),
  /** Costo por unidad sin IVA, ya con el descuento del concepto; 4 decimales. */
  unitCost: z.string(),
  /** Texto de la unidad ("Pieza"). */
  unit: z.string().nullable(),
  /** `ClaveUnidad` del SAT (H87, KT, LTR, E48…). */
  satUnitKey: z.string().nullable(),
  /** `ClaveProdServ` del SAT. */
  satProductKey: z.string().nullable(),
})
export type PurchaseLine = z.infer<typeof purchaseLineSchema>

export const purchaseDocumentSchema = z.object({
  type: cfdiTypeSchema,
  uuid: z.string().nullable(),
  /** Serie y folio de la factura ("A-1234"). */
  invoice: z.string().nullable(),
  /** Fecha de emisión (AAAA-MM-DD). */
  issuedOn: z.string(),
  issuer: z.object({ rfc: z.string(), name: z.string().nullable() }),
  receiverRfc: z.string().nullable(),
  total: z.string(),
  /** Folios fiscales de los CFDI relacionados (la factura que cancela una nota de crédito). */
  relatedUuids: z.string().array(),
  lines: purchaseLineSchema.array(),
  /** De dónde salió: del XML (exacto) o leído del PDF por la IA (hay que confirmarlo). */
  source: z.enum(['xml', 'pdf']),
})
export type PurchaseDocument = z.infer<typeof purchaseDocumentSchema>

/** Lo que cada concepto es: refacción que entra al almacén o gasto que no. */
export const PURCHASE_LINE_KINDS = ['part', 'expense'] as const
export const purchaseLineKindSchema = z.enum(PURCHASE_LINE_KINDS)
export type PurchaseLineKind = z.infer<typeof purchaseLineKindSchema>

export const AI_CONFIDENCE = ['high', 'low'] as const

export const proposedApplicationSchema = z.object({
  make: z.string(),
  model: z.string(),
  yearFrom: z.number().int().nullable(),
  yearTo: z.number().int().nullable(),
  engine: z.string().nullable(),
})
export type ProposedApplication = z.infer<typeof proposedApplicationSchema>

/** Lo que la IA propone para un concepto que no se reconoció en el catálogo. */
export const partProposalSchema = z.object({
  kind: purchaseLineKindSchema,
  name: z.string(),
  brandName: z.string().nullable(),
  /** Marca del catálogo con ese nombre, si ya existe. */
  brandId: z.uuid().nullable(),
  /** Número de parte del fabricante; solo si aparece tal cual en la factura. */
  partNumber: z.string().nullable(),
  supplierCode: z.string().nullable(),
  categoryName: z.string().nullable(),
  /** Categoría del catálogo con ese nombre, si ya existe. */
  categoryId: z.uuid().nullable(),
  unit: partUnitSchema,
  /** Si es gasto: en qué categoría de gastos va. */
  expenseCategory: expenseCategorySchema.nullable(),
  applications: proposedApplicationSchema.array(),
  /** Refacción del catálogo que parece ser la misma (otro nombre u otro proveedor). */
  existingPart: partSummarySchema.nullable(),
  warnings: z.string().array(),
  confidence: z.enum(AI_CONFIDENCE),
})
export type PartProposal = z.infer<typeof partProposalSchema>

export const proposePartsInputSchema = z.object({
  issuer: z.object({ rfc: z.string().trim().max(13), name: z.string().nullable() }),
  lines: z
    .object({
      code: z.string().trim().max(100).nullable(),
      description: z.string().trim().min(1).max(1000),
      unit: z.string().max(60).nullable(),
      satUnitKey: z.string().max(10).nullable(),
      satProductKey: z.string().max(10).nullable(),
    })
    .array()
    .min(1)
    .max(100),
})
export type ProposePartsInput = z.output<typeof proposePartsInputSchema>

export const partProposalsSchema = z.object({ proposals: partProposalSchema.array() })
export type PartProposals = z.infer<typeof partProposalsSchema>

/** Tamaño máximo del PDF de una factura. */
export const MAX_INVOICE_PDF_BYTES = 5 * 1024 * 1024

/**
 * Categorías que la IA puede proponer cuando el taller aún no tiene las suyas
 * (se suman a las del catálogo). Son datos de pantalla, en español.
 */
export const SUGGESTED_PART_CATEGORIES = [
  'Aceites', 'Alternadores', 'Amortiguadores', 'Amortiguadores de cofre y cajuela', 'Anticongelantes', 'Balatas',
  'Baleros', 'Bandas', 'Baterías', 'Bieletas', 'Birlos y tuercas', 'Bobinas', 'Bombas de aceite', 'Bombas de agua',
  'Bombas de clutch', 'Bombas de frenos', 'Bombas de gasolina', 'Bombas y motores limpiaparabrisas', 'Brazos', 'Bujes',
  'Bujías', 'Bulbos', 'Cables para bujías', 'Cajas de dirección', 'Calipers y repuestos', 'Carrocería y molduras',
  'Catalizadores y escape', 'Chapas y manijas', 'Chicotes y cables de control', 'Cilindros de rueda', 'Claxon', 'Clutch',
  'Computadoras y módulos', 'Condensadores', 'Crucetas', 'Cubrepolvos', 'Cuerpos de aceleración', 'Depósitos',
  'Distribuidores', 'Ejes y flechas', 'Engranes', 'Espejos', 'Faros y calaveras', 'Filtros de aceite', 'Filtros de aire',
  'Filtros de cabina', 'Filtros de gasolina', 'Filtros de transmisión', 'Focos', 'Fusibles', 'Herramientas', 'Horquillas',
  'Hules', 'Inyectores', 'Interruptores', 'Juntas', 'Kits de distribución', 'Lijas', 'Líquidos', 'Llantas', 'Mangueras',
  'Marchas', 'Motor', 'Motoventiladores', 'Plumas limpiaparabrisas', 'Poleas', 'Radiadores', 'Relevadores',
  'Repuestos de carburador', 'Repuestos de dirección', 'Resortes y seguros', 'Retenes', 'Rotores de freno', 'Rótulas',
  'Selladores y adhesivos', 'Sensores', 'Soportes', 'Tambores', 'Tapetes y accesorios', 'Tapones', 'Tensores',
  'Terminales de dirección', 'Terminales y cables eléctricos', 'Termostatos', 'Tomas de agua', 'Tornillería y abrazaderas',
  'Transmisión', 'Válvulas y solenoides', 'Varillas',
] as const

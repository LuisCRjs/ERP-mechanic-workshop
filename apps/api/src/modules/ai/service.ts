import { partNumberKey, type PartUnit, type PurchaseDocument } from '@erp/shared'
import { BusinessError } from '../../lib/errors.ts'
import {
  type AiClient,
  AiUnavailableError,
  type LineProposal,
  type MatchReturnsRequest,
  type ProposeLinesRequest,
  type ReturnMatch,
} from './client.ts'

/*
 * Módulo `ai`: la IA propone y el usuario confirma. Aquí se aplican los
 * candados que no dependen del modelo: un número de parte o clave que no
 * aparezca tal cual en la factura se descarta, la categoría tiene que ser de
 * la lista, y todo lo leído de un PDF queda marcado para confirmarse.
 */

const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/

/** Propuesta ya revisada por los candados (sin `index`: va en el orden de los conceptos). */
export type CheckedProposal = Omit<LineProposal, 'index' | 'unit' | 'brand' | 'category'> & {
  brandName: string | null
  categoryName: string | null
  unit: PartUnit
}

/** ¿`value` aparece en `source`, sin contar espacios, guiones ni mayúsculas? */
export function appearsIn(value: string, source: string) {
  const key = partNumberKey(value)
  return key.length >= 3 && partNumberKey(source).includes(key)
}

/** Aplica los candados a la propuesta del modelo para un concepto. */
export function checkProposal(
  line: ProposeLinesRequest['lines'][number],
  proposal: LineProposal | undefined,
  categories: string[],
): CheckedProposal {
  if (!proposal) {
    return {
      kind: 'part',
      name: line.description.toUpperCase(),
      brandName: null,
      partNumber: null,
      supplierCode: line.code,
      categoryName: null,
      unit: 'piece',
      expenseCategory: null,
      applications: [],
      warnings: ['La IA no propuso nada para este concepto'],
      confidence: 'low',
    }
  }
  const source = `${line.code ?? ''} ${line.description}`
  const warnings = [...proposal.warnings]
  let partNumber = proposal.partNumber?.trim() || null
  if (partNumber && !appearsIn(partNumber, source)) {
    warnings.push(`La IA propuso el número ${partNumber}, que no está en la factura: se quitó`)
    partNumber = null
  }
  const supplierCode = line.code ?? (proposal.supplierCode && appearsIn(proposal.supplierCode, source) ? proposal.supplierCode : null)
  const category = proposal.category ? (categories.find((c) => c.toLowerCase() === proposal.category!.toLowerCase()) ?? null) : null
  const thisYear = new Date().getFullYear() + 1
  const year = (y: number | null) => (y !== null && y >= 1950 && y <= thisYear ? y : null)
  return {
    kind: proposal.kind,
    name: proposal.name.trim().toUpperCase() || line.description.toUpperCase(),
    brandName: proposal.brand?.trim().toUpperCase() || null,
    partNumber,
    supplierCode,
    categoryName: proposal.kind === 'part' ? category : null,
    unit: proposal.unit ?? 'piece',
    expenseCategory: proposal.kind === 'expense' ? (proposal.expenseCategory ?? 'other') : null,
    applications: proposal.applications
      .filter((a) => a.make.trim() && a.model.trim())
      .map((a) => ({ ...a, yearFrom: year(a.yearFrom), yearTo: year(a.yearTo) })),
    warnings,
    confidence: proposal.confidence,
  }
}

/** Propuesta para un concepto de nota de crédito, ya con candados: la pieza es una de las candidatas o ninguna. */
export type CheckedReturnMatch = { kind: 'return' | 'discount'; candidate: number | null; warnings: string[] }

export function checkReturnMatch(match: ReturnMatch | undefined, candidates: number): CheckedReturnMatch {
  if (!match) return { kind: 'discount', candidate: null, warnings: ['La IA no propuso nada para este concepto'] }
  const warnings = [...match.warnings]
  const valid = match.candidate !== null && Number.isInteger(match.candidate) && match.candidate >= 0 && match.candidate < candidates
  if (match.kind === 'return' && !valid) {
    warnings.push('La IA cree que es devolución pero no supo de qué pieza: elígela')
    return { kind: 'return', candidate: null, warnings }
  }
  if (match.confidence === 'low') warnings.push('La IA no está segura: revísalo')
  return match.kind === 'return' ? { kind: 'return', candidate: match.candidate, warnings } : { kind: 'discount', candidate: null, warnings }
}

const fixed = (n: number, digits: number) => (Number.isFinite(n) ? n.toFixed(digits) : '0')

export function createAiService({ client }: { client: AiClient | null }) {
  async function call<T>(fn: (c: AiClient) => Promise<T>): Promise<T> {
    if (!client) throw new BusinessError(503, 'La IA no está configurada (falta ANTHROPIC_API_KEY)')
    try {
      return await fn(client)
    } catch (error) {
      if (error instanceof AiUnavailableError) throw new BusinessError(503, error.message)
      throw error
    }
  }

  return {
    /** Lee el PDF de una factura con la misma forma que el XML. */
    async readInvoicePdf(pdf: Uint8Array): Promise<PurchaseDocument> {
      const r = await call((c) => c.readInvoicePdf(pdf))
      const uuid = r.uuid?.trim().toUpperCase() ?? null
      return {
        type: r.type,
        uuid: uuid && UUID.test(uuid) ? uuid : null,
        invoice: r.invoice?.trim() || null,
        issuedOn: /^\d{4}-\d{2}-\d{2}$/.test(r.issuedOn) ? r.issuedOn : new Date().toISOString().slice(0, 10),
        issuer: { rfc: r.issuer.rfc.trim().toUpperCase(), name: r.issuer.name?.trim() || null },
        receiverRfc: r.receiverRfc?.trim().toUpperCase() || null,
        total: fixed(r.total, 2),
        relatedUuids: r.relatedUuids.map((u) => u.trim().toUpperCase()).filter((u) => UUID.test(u)),
        lines: r.lines.map((l) => ({
          code: l.code?.trim() || null,
          description: l.description.trim(),
          quantity: String(Number(fixed(l.quantity, 3))),
          unitCost: fixed(l.unitCost, 4),
          unit: l.unit,
          satUnitKey: l.satUnitKey?.trim().toUpperCase() || null,
          satProductKey: l.satProductKey?.trim() || null,
        })),
        source: 'pdf',
      }
    },

    /** Propone qué es cada concepto, con los candados aplicados; en el mismo orden. */
    async proposeLines(request: ProposeLinesRequest): Promise<CheckedProposal[]> {
      const proposals = await call((c) => c.proposeLines(request))
      const byIndex = new Map(proposals.map((p) => [p.index, p]))
      return request.lines.map((line, i) => checkProposal(line, byIndex.get(i), request.categories))
    },

    /** Para los conceptos de una nota de crédito: qué pieza se devuelve (solo de las candidatas) o si es descuento. */
    async matchReturns(request: MatchReturnsRequest): Promise<CheckedReturnMatch[]> {
      if (request.lines.length === 0) return []
      const matches = await call((c) => c.matchReturns(request))
      const byIndex = new Map(matches.map((m) => [m.index, m]))
      return request.lines.map((_, i) => checkReturnMatch(byIndex.get(i), request.candidates.length))
    },
  }
}

export type AiService = ReturnType<typeof createAiService>

import { createHash } from 'node:crypto'
import { z } from 'zod'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type AiClient,
  AiUnavailableError,
  invoiceReadingSchema,
  lineProposalSchema,
  type MatchReturnsRequest,
  type ProposeLinesRequest,
} from './client.ts'

/*
 * Cliente de IA que repite respuestas grabadas, para desarrollar y probar sin
 * clave (AI_REPLAY_DIR). Estructura de la carpeta:
 *   pdf/<sha256 del PDF>.json         lectura de la factura (InvoiceReading)
 *   lines/<lineReplayKey>.json        propuesta para un concepto (sin `index`)
 *   returns/<lineReplayKey>.json      nota de crédito: { kind, candidateCode, warnings, confidence }
 *                                     (la pieza va por su código, no por posición)
 */

const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex')

/** Llave de un concepto grabado: su clave y descripción, sin espacios ni mayúsculas. */
export function lineReplayKey(line: { code: string | null; description: string }) {
  return sha256(`${line.code ?? ''}|${line.description}`.toUpperCase().replace(/\s+/g, ''))
}

export function createReplayClient(dir: string): AiClient {
  async function load(path: string) {
    try {
      return JSON.parse(await readFile(join(dir, path), 'utf8')) as unknown
    } catch {
      throw new AiUnavailableError('La IA no está configurada y no hay respuesta grabada para este documento')
    }
  }

  return {
    async readInvoicePdf(pdf) {
      return invoiceReadingSchema.parse(await load(join('pdf', `${sha256(pdf)}.json`)))
    },
    async proposeLines({ lines }: ProposeLinesRequest) {
      return Promise.all(
        lines.map(async (line, index) => ({
          // Las respuestas grabadas antes de que existiera `expenseCategory` no lo traen.
          ...lineProposalSchema
            .omit({ index: true })
            .parse({ expenseCategory: null, ...(await load(join('lines', `${lineReplayKey(line)}.json`))) as object }),
          index,
        })),
      )
    },

    async matchReturns({ lines, candidates }: MatchReturnsRequest) {
      return Promise.all(
        lines.map(async (line, index) => {
          const r = recordedReturn.parse(await load(join('returns', `${lineReplayKey(line)}.json`)))
          const candidate = r.candidateCode ? candidates.findIndex((c) => c.code === r.candidateCode) : -1
          return { index, kind: r.kind, candidate: candidate >= 0 ? candidate : null, warnings: r.warnings, confidence: r.confidence }
        }),
      )
    },
  }
}

const recordedReturn = z.object({
  kind: z.enum(['return', 'discount']),
  candidateCode: z.string().nullable(),
  warnings: z.string().array().default([]),
  confidence: z.enum(['high', 'low']).default('high'),
})

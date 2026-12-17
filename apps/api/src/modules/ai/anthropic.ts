import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { z } from 'zod'
import {
  type AiClient,
  AiUnavailableError,
  invoiceReadingSchema,
  lineProposalsSchema,
  type MatchReturnsRequest,
  type ProposeLinesRequest,
  returnMatchesSchema,
} from './client.ts'
import { MATCH_RETURNS_PROMPT, proposeLinesPrompt, READ_INVOICE_PROMPT } from './prompts.ts'

/** El más barato que lee PDF y clasifica bien las refacciones (probado con facturas reales). */
export const DEFAULT_AI_MODEL = 'claude-haiku-5-5'

/** Cliente de IA con Claude (Anthropic). */
export function createAnthropicClient({ apiKey, model = DEFAULT_AI_MODEL }: { apiKey: string; model?: string }): AiClient {
  const client = new Anthropic({ apiKey })

  async function ask<T extends z.ZodType>(system: string, content: Anthropic.ContentBlockParam[], schema: T): Promise<z.infer<T>> {
    let response
    try {
      response = await client.messages.parse({
        model,
        max_tokens: 16000,
        system,
        messages: [{ role: 'user', content }],
        output_config: { effort: 'medium', format: zodOutputFormat(schema) },
      })
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) throw new AiUnavailableError('La clave de la IA no es válida')
      if (error instanceof Anthropic.RateLimitError) throw new AiUnavailableError('La IA está saturada; intenta en un momento')
      if (error instanceof Anthropic.APIError) throw new AiUnavailableError(`La IA respondió con un error (${error.status})`)
      throw new AiUnavailableError('No se pudo conectar con la IA')
    }
    if (response.stop_reason === 'refusal') throw new AiUnavailableError('La IA no quiso procesar este documento')
    if (response.stop_reason === 'max_tokens') throw new AiUnavailableError('El documento es demasiado largo para la IA')
    if (!response.parsed_output) throw new AiUnavailableError('La IA respondió algo que no se pudo leer')
    return response.parsed_output
  }

  return {
    readInvoicePdf: (pdf) =>
      ask(
        READ_INVOICE_PROMPT,
        [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: Buffer.from(pdf).toString('base64') } },
          { type: 'text', text: 'Lee este comprobante.' },
        ],
        invoiceReadingSchema,
      ),

    async proposeLines({ issuer, lines, categories }: ProposeLinesRequest) {
      const result = await ask(
        proposeLinesPrompt(categories),
        [{ type: 'text', text: JSON.stringify({ issuer, lines: lines.map((l, index) => ({ index, ...l })) }) }],
        lineProposalsSchema,
      )
      return result.items
    },

    async matchReturns({ lines, candidates }: MatchReturnsRequest) {
      const payload = { lines: lines.map((l, index) => ({ index, ...l })), candidates: candidates.map((c, index) => ({ index, ...c })) }
      return (await ask(MATCH_RETURNS_PROMPT, [{ type: 'text', text: JSON.stringify(payload) }], returnMatchesSchema)).items
    },
  }
}

import { ApiError, FinishReason, GoogleGenAI, type Part } from '@google/genai'
import { z } from 'zod'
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

/** El más barato de Google que lee PDF y da JSON con esquema. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'

/** JSON Schema para `responseJsonSchema` (Gemini no acepta la llave `$schema`). */
function jsonSchemaOf(schema: z.ZodType) {
  const { $schema: _, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>
  return rest
}

/** Cliente de IA con Gemini (Google). Mismas instrucciones y esquemas que el de Claude. */
export function createGeminiClient({ apiKey, model = DEFAULT_GEMINI_MODEL }: { apiKey: string; model?: string }): AiClient {
  const ai = new GoogleGenAI({ apiKey })

  async function ask<T extends z.ZodType>(system: string, parts: Part[], schema: T): Promise<z.infer<T>> {
    let response
    try {
      response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: system,
          responseMimeType: 'application/json',
          responseJsonSchema: jsonSchemaOf(schema),
          maxOutputTokens: 16000,
        },
      })
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 400 && /api key/i.test(error.message)) throw new AiUnavailableError('La clave de la IA no es válida')
        if (error.status === 401 || error.status === 403) throw new AiUnavailableError('La clave de la IA no es válida o no tiene acceso a este modelo')
        if (error.status === 404) throw new AiUnavailableError(`El modelo ${model} no está disponible para esta cuenta`)
        if (error.status === 429) throw new AiUnavailableError('La IA está saturada o se acabó la cuota; intenta en un momento')
        throw new AiUnavailableError(`La IA respondió con un error (${error.status})`)
      }
      throw new AiUnavailableError('No se pudo conectar con la IA')
    }
    if (response.promptFeedback?.blockReason) throw new AiUnavailableError('La IA no quiso procesar este documento')
    const finish = response.candidates?.[0]?.finishReason
    if (finish === FinishReason.MAX_TOKENS) throw new AiUnavailableError('El documento es demasiado largo para la IA')
    if (finish && finish !== FinishReason.STOP) throw new AiUnavailableError('La IA no quiso procesar este documento')
    try {
      return schema.parse(JSON.parse(response.text ?? ''))
    } catch {
      throw new AiUnavailableError('La IA respondió algo que no se pudo leer')
    }
  }

  return {
    readInvoicePdf: (pdf) =>
      ask(
        READ_INVOICE_PROMPT,
        [{ inlineData: { mimeType: 'application/pdf', data: Buffer.from(pdf).toString('base64') } }, { text: 'Lee este comprobante.' }],
        invoiceReadingSchema,
      ),

    async proposeLines({ issuer, lines, categories }: ProposeLinesRequest) {
      const result = await ask(
        proposeLinesPrompt(categories),
        [{ text: JSON.stringify({ issuer, lines: lines.map((l, index) => ({ index, ...l })) }) }],
        lineProposalsSchema,
      )
      return result.items
    },

    async matchReturns({ lines, candidates }: MatchReturnsRequest) {
      const payload = { lines: lines.map((l, index) => ({ index, ...l })), candidates: candidates.map((c, index) => ({ index, ...c })) }
      return (await ask(MATCH_RETURNS_PROMPT, [{ text: JSON.stringify(payload) }], returnMatchesSchema)).items
    },
  }
}

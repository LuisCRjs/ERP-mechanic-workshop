import { z } from 'zod'

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  db: z.enum(['ok', 'error']),
  version: z.string(),
  time: z.iso.datetime(),
})

export type HealthResponse = z.infer<typeof healthResponseSchema>

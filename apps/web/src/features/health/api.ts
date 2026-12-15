import { type HealthResponse, healthResponseSchema } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

export async function fetchHealth(): Promise<HealthResponse> {
  // 503 también trae un cuerpo válido (status=degraded), así que no lo tratamos como excepción.
  const res = await api.get('/health', { validateStatus: (s) => s === 200 || s === 503 })
  return healthResponseSchema.parse(res.data)
}

export function useHealth() {
  return useQuery({ queryKey: ['health'], queryFn: fetchHealth, refetchInterval: 15_000 })
}

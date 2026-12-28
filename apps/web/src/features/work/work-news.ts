import { formatOrderNumber, type OrderStatus, type Role, vehicleLabel, type WorkOrder } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { workQueryOptions } from './api'

export type SeenOrder = { status: OrderStatus; missingParts: number | null }
const snapshot = (o: WorkOrder): SeenOrder => ({ status: o.status, missingParts: o.missingParts })

/** Qué hay de nuevo en la orden desde la última vez que se vio; null si nada que le toque al mecánico. */
export function workNews(seen: SeenOrder | undefined, order: SeenOrder): string | null {
  if (!seen) return 'Nueva'
  if (seen.status !== order.status) {
    if (order.status === 'approved') return 'Autorizada'
    if (order.status === 'in_progress' && seen.status === 'finished') return 'Regresó a trabajo'
    if (order.status === 'diagnosis' || order.status === 'reception') return 'Regresó a diagnóstico'
  }
  if (seen.missingParts !== null && order.missingParts !== null && order.missingParts < seen.missingParts) {
    return order.missingParts === 0 ? 'Ya están todas sus piezas' : 'Llegó una pieza'
  }
  return null
}

/** Cómo estaba cada orden al abrirla por última vez en este dispositivo (estado de UI). */
export const useSeenOrders = create<{ seen: Record<string, SeenOrder>; markSeen: (o: WorkOrder) => void }>()(
  persist(
    (set) => ({
      seen: {},
      markSeen: (o) => set((s) => ({ seen: { ...s.seen, [o.id]: snapshot(o) } })),
    }),
    { name: 'erp-work-seen' },
  ),
)

/** Avisa al mecánico de lo que cambia en sus órdenes. Devuelve cuántas tienen novedades. */
export function useWorkNotice(role: Role): number {
  const router = useRouter()
  const { data } = useQuery({ ...workQueryOptions, enabled: role === 'mechanic' })
  const seen = useSeenOrders((s) => s.seen)
  const known = useRef<Record<string, SeenOrder> | null>(null)

  useEffect(() => {
    if (!data) return
    const previous = known.current
    known.current = Object.fromEntries(data.map((o) => [o.id, snapshot(o)]))
    // Al entrar no se avisa de lo que ya estaba: se ve marcado en la lista.
    if (!previous) return
    for (const o of data) {
      const news = workNews(previous[o.id], o)
      if (!news || router.state.location.pathname === `/work/${o.id}`) continue
      toast.info(news === 'Nueva' ? `Te asignaron ${formatOrderNumber(o.number)}` : `${formatOrderNumber(o.number)}: ${news}`, {
        id: `work-${o.id}`,
        description: vehicleLabel(o.vehicle),
        duration: 15_000,
        action: { label: 'Abrir', onClick: () => void router.navigate({ to: '/work/$orderId', params: { orderId: o.id } }) },
      })
    }
  }, [data, router])

  return data?.filter((o) => workNews(seen[o.id], o)).length ?? 0
}

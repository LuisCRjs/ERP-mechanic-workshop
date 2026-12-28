import { formatOrderNumber, partRequestList, pendingKind, type Role, vehicleLabel } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { draftOrdersQueryOptions, pendingOrdersQueryOptions } from './api'
import { pendingPartsQueryOptions } from './parts-api'
import { canUseOrders } from './permissions'

/**
 * Consulta la bandeja del mostrador y avisa en pantalla cuando llega una orden
 * por cotizar. Devuelve cuántos pendientes esperan al mostrador (los que
 * esperan al cliente no cuentan).
 */
export function usePendingNotice(role: Role): number {
  const router = useRouter()
  const { data } = useQuery({ ...pendingOrdersQueryOptions, enabled: canUseOrders(role) })
  const { data: parts } = useQuery({ ...pendingPartsQueryOptions, enabled: canUseOrders(role) })
  const { data: drafts } = useQuery({ ...draftOrdersQueryOptions, enabled: canUseOrders(role) })
  const knownDrafts = useRef<Set<string> | null>(null)
  const knownRejected = useRef<Set<string> | null>(null)
  const known = useRef<Set<string> | null>(null)

  useEffect(() => {
    if (!data) return
    const toQuote = data.filter((o) => pendingKind(o) === 'to_quote')
    const previous = known.current
    known.current = new Set(toQuote.map((o) => o.id))
    // Al entrar no se avisa de lo que ya estaba: se ve en la bandeja.
    if (!previous) return
    for (const o of toQuote) {
      const path = `/orders/${o.id}`
      // En la propia orden ya se ve (por ejemplo, si la movió esta misma persona).
      if (previous.has(o.id) || router.state.location.pathname === path) continue
      toast.info(`${formatOrderNumber(o.number)} lista para cotizar`, {
        id: `to-quote-${o.id}`,
        description: [vehicleLabel(o.vehicle), o.mechanic?.name].filter(Boolean).join(', '),
        duration: 15_000,
        action: { label: 'Cotizar', onClick: () => void router.navigate({ to: '/orders/$orderId', params: { orderId: o.id } }) },
      })
    }
  }, [data, router])

  // El mecánico reportó que una pieza no le queda: hay que volver a pedirla.
  useEffect(() => {
    if (!parts) return
    const rejected = parts.requests.filter((r) => partRequestList(r) === 'to_return')
    const previous = knownRejected.current
    knownRejected.current = new Set(rejected.map((r) => r.id))
    if (!previous) return
    for (const r of rejected) {
      if (previous.has(r.id)) continue
      toast.warning(`${r.description} no le quedó a ${vehicleLabel(r.order.vehicle)}`, {
        id: `rejected-${r.id}`,
        description: r.note,
        duration: 15_000,
        action: { label: 'Ver', onClick: () => void router.navigate({ to: '/' }) },
      })
    }
  }, [parts, router])

  // Pidió algo más con la cotización ya enviada o autorizada.
  useEffect(() => {
    if (!drafts) return
    const previous = knownDrafts.current
    knownDrafts.current = new Set(drafts.flatMap((o) => o.drafts.map((d) => d.id)))
    if (!previous) return
    for (const o of drafts) {
      const added = o.drafts.filter((d) => !previous.has(d.id))
      if (added.length === 0 || router.state.location.pathname === `/orders/${o.id}`) continue
      toast.info(`${added[0]!.author.name} pidió algo más para ${vehicleLabel(o.vehicle)}`, {
        id: `drafts-${o.id}`,
        description: added.map((d) => d.description).join(', '),
        duration: 15_000,
        action: { label: 'Atender', onClick: () => void router.navigate({ to: '/orders/$orderId', params: { orderId: o.id } }) },
      })
    }
  }, [drafts, router])

  const orders = data?.filter((o) => pendingKind(o) !== 'awaiting_approval').length ?? 0
  // Lo que viene en camino solo cuenta si ya se atrasó.
  const requests =
    parts?.requests.filter((r) => {
      const list = partRequestList(r)
      return list === 'to_capture' || list === 'to_return' || r.overdue || (role === 'admin' && r.priceReview === 'pending')
    }).length ?? 0
  return orders + (drafts?.length ?? 0) + (parts?.toOrder.length ?? 0) + requests
}

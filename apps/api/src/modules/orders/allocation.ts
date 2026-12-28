/*
 * Reparto de una refacción entre las órdenes aprobadas que la necesitan.
 * Cantidades en milésimas enteras, como las existencias.
 */

export type PartNeed = {
  itemId: string
  need: number
  /** Llegó para esta partida y su entrada ya está en la existencia. */
  arrivedCaptured: number
  /** Llegó para esta partida pero su factura no se ha capturado: no está en la existencia. */
  arrivedUncaptured: number
  ordered: number
}
export type PartAllocation = { itemId: string; arrived: number; ordered: number; fromStock: number; missing: number }

/**
 * `needs` viene en el orden en que se aprobaron las órdenes: la primera aparta
 * la existencia. Lo que llegó para una partida es suyo y no se reparte.
 * `owed`: piezas instaladas y descontadas cuya entrada falta; `blocked`: piezas
 * que no le quedaron a un vehículo y siguen contadas en la existencia.
 */
export function allocatePart(stock: number, needs: PartNeed[], { owed = 0, blocked = 0 } = {}): PartAllocation[] {
  let pool = stock + owed - blocked - needs.reduce((sum, n) => sum + Math.min(n.arrivedCaptured, n.need), 0)
  return needs.map((n) => {
    const arrived = Math.min(n.need, n.arrivedCaptured + n.arrivedUncaptured)
    const ordered = Math.min(n.need - arrived, n.ordered)
    const rest = n.need - arrived - ordered
    const fromStock = Math.min(rest, Math.max(0, pool))
    pool -= fromStock
    return { itemId: n.itemId, arrived, ordered, fromStock, missing: rest - fromStock }
  })
}

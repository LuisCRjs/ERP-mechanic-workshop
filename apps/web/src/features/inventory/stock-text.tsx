import { formatPartQuantity, isBelowMin, type PartSummary } from '@erp/shared'

type Stock = Pick<PartSummary, 'stock' | 'minStock' | 'unit'>

/** Aviso de existencia: en cero está agotada aunque no tenga mínimo capturado. */
export function stockWarning(p: Pick<Stock, 'stock' | 'minStock'>): { text: string; className: string } | null {
  const n = Number(p.stock)
  if (n < 0) return { text: 'Menos de cero', className: 'text-destructive' }
  if (n === 0) return { text: 'Agotada', className: 'text-destructive' }
  if (isBelowMin(p)) return { text: 'Queda poco', className: 'text-warning' }
  return null
}

/** "36 litros", con su aviso debajo si queda poco o nada. */
export function StockText({ part }: { part: Stock }) {
  const warning = stockWarning(part)
  return (
    <span className="tabular-nums">
      {formatPartQuantity(part.stock, part.unit)}
      {warning ? <span className={`block text-sm font-normal ${warning.className}`}>{warning.text}</span> : null}
    </span>
  )
}

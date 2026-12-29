import { formatOrderNumber, formatQuantity, type PartRequest, partRequestList } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { pendingPartsQueryOptions } from '@/features/orders/parts-api'

/** Piezas pedidas a este proveedor para alguna orden y que su factura todavía no se captura. */
export function useExpectedParts(supplierId: string): PartRequest[] {
  const { data } = useQuery({ ...pendingPartsQueryOptions, enabled: !!supplierId })
  if (!supplierId || !data) return []
  return data.requests.filter((r) => r.supplier?.id === supplierId && !r.captured && partRequestList(r) !== null)
}

export const expectedText = (r: PartRequest) => `${r.description} × ${formatQuantity(r.quantity)}, ${formatOrderNumber(r.order.number)}`

/** En la captura de la entrada: lo que se espera de este proveedor y aún no está en los renglones. */
export function ExpectedParts({ rows, onAdd }: { rows: PartRequest[]; onAdd: (r: PartRequest) => void }) {
  if (rows.length === 0) return null
  return (
    <section className="grid min-w-0 gap-2 rounded-xl border bg-card p-4 text-sm shadow-sm sm:px-6" aria-label="Piezas que se esperan de este proveedor">
      <h2 className="text-base font-semibold">Piezas que se esperan de este proveedor</h2>
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>{expectedText(r)}</span>
            <Button type="button" variant="outline" onClick={() => onAdd(r)}>
              Agregar a la entrada
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

import { formatCost, type Part, type PartSupplier } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Star, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDay } from '@/features/inventory/receipts-page'
import { readApiError } from '@/lib/api'
import { partSuppliersQueryOptions, useRemovePartSupplier, useSetPartSupplier } from './api'
import { SupplierPicker } from './supplier-picker'

/**
 * Quién vende la refacción, a qué costo se le compró la última vez y cuál es el
 * preferido (★). La clave del proveedor sirve para reconocerla en su factura XML.
 */
export function PartSuppliersSection({ part, showPrices }: { part: Part; showPrices: boolean }) {
  const { data = [] } = useQuery(partSuppliersQueryOptions(part.id))
  const set = useSetPartSupplier(part.id)
  const remove = useRemovePartSupplier(part.id)
  const [adding, setAdding] = useState(false)

  async function save(s: PartSupplier, patch: { supplierCode?: string | null; preferred?: boolean }) {
    try {
      await set.mutateAsync({
        supplierId: s.supplier.id,
        supplierCode: patch.supplierCode !== undefined ? patch.supplierCode : s.supplierCode,
        preferred: patch.preferred ?? s.preferred,
      })
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <section className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Proveedores</h2>
        {!adding ? (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Agregar proveedor
          </Button>
        ) : null}
      </div>
      {adding ? (
        <div className="grid max-w-md gap-2">
          <SupplierPicker
            id="part-supplier"
            autoFocus
            onPick={async (s) => {
              try {
                await set.mutateAsync({ supplierId: s.id, supplierCode: null, preferred: data.length === 0 })
                setAdding(false)
              } catch (err) {
                toast.error(readApiError(err).message)
              }
            }}
          />
          <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAdding(false)}>
            Cancelar
          </Button>
        </div>
      ) : null}
      {data.length === 0 && !adding ? (
        <p className="text-sm text-muted-foreground">Aparecen solos al aplicar entradas; también se pueden agregar a mano.</p>
      ) : (
        <div className="flex flex-wrap gap-3">
          {data.map((s) => (
            <div key={s.supplier.id} className={`grid w-64 gap-1 rounded-lg border bg-background p-3 text-sm ${s.preferred ? 'border-amber-400' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <Link to="/suppliers/$supplierId" params={{ supplierId: s.supplier.id }} className="font-medium hover:underline">
                  {s.supplier.name}
                </Link>
                <span className="flex">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={s.preferred ? `${s.supplier.name} es el preferido` : `Hacer preferido a ${s.supplier.name}`}
                    aria-pressed={s.preferred}
                    onClick={() => save(s, { preferred: !s.preferred })}
                  >
                    <Star className={s.preferred ? 'fill-amber-400 text-amber-500' : ''} aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={`Quitar ${s.supplier.name}`}
                    onClick={() => remove.mutateAsync(s.supplier.id).catch((err) => toast.error(readApiError(err).message))}
                  >
                    <X aria-hidden />
                  </Button>
                </span>
              </div>
              {showPrices ? (
                <div className="text-muted-foreground">
                  {s.lastCost ? (
                    <>
                      Último costo <span className="font-medium text-foreground tabular-nums">{formatCost(s.lastCost)}</span>
                      {s.lastReceivedOn ? ` · ${formatDay(s.lastReceivedOn)}` : ''}
                    </>
                  ) : (
                    'Sin compras todavía'
                  )}
                </div>
              ) : null}
              <label className="flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
                Su clave
                <Input
                  key={s.supplierCode ?? ''}
                  defaultValue={s.supplierCode ?? ''}
                  aria-label={`Clave de ${s.supplier.name}`}
                  className="h-7 font-mono text-xs"
                  onBlur={(e) => {
                    const v = e.target.value.trim() || null
                    if (v !== s.supplierCode) void save(s, { supplierCode: v })
                  }}
                />
              </label>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

import { formatMoney, formatPartQuantity, type Part } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Star, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { readApiError } from '@/lib/api'
import { equivalentsQueryOptions, useLinkEquivalents, useUnlinkEquivalent } from './api'
import { PartPicker } from './part-picker'

/** Equivalentes como tarjetas: la marca preferida primero (★). Se ligan buscando. */
export function EquivalentsSection({ part, showPrices, canEdit }: { part: Part; showPrices: boolean; canEdit: boolean }) {
  const { data = [] } = useQuery(equivalentsQueryOptions(part.id))
  const link = useLinkEquivalents()
  const unlink = useUnlinkEquivalent()
  const [linking, setLinking] = useState(false)

  return (
    <section className="grid gap-2">
      <h2 className="font-medium">Equivalentes</h2>
      <div className="flex flex-wrap gap-3">
        {data.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay otras refacciones que sirvan igual.</p> : null}
        {data.map((p, i) => (
          <div key={p.id} className="relative grid w-full gap-0.5 rounded-lg sm:w-56 border bg-background p-3 text-sm">
            {canEdit ? (
              <button
                type="button"
                aria-label={`Ya no es equivalente: ${p.partNumber ?? p.name}`}
                className="absolute top-1 right-1 grid place-items-center rounded-full p-1 touch:size-11 text-muted-foreground hover:bg-muted"
                onClick={() =>
                  unlink.mutate(
                    { id: part.id, otherId: p.id },
                    {
                      onSuccess: () => toast.success('Ya no son equivalentes'),
                      onError: (e) => toast.error(readApiError(e).message),
                    },
                  )
                }
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
            <Link to="/parts/$partId" params={{ partId: p.id }} className="pr-5 font-medium touch:pr-10 hover:underline">
              {i === 0 && p.brand ? <Star className="mr-1 inline size-3.5 fill-amber-400 text-amber-400" aria-label="Preferida" /> : null}
              {[p.brand?.name, p.partNumber].filter(Boolean).join(' ') || p.name}
            </Link>
            <span className="text-xs text-muted-foreground">{p.name}</span>
            <span className="flex justify-between">
              {showPrices && p.price ? <span className="tabular-nums">{formatMoney(p.price)}</span> : <span />}
              <span className={`text-xs tabular-nums ${Number(p.stock) <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                Hay {formatPartQuantity(p.stock, p.unit)}
              </span>
            </span>
          </div>
        ))}
        {canEdit ? (
          <button
            type="button"
            onClick={() => setLinking(true)}
            className="grid w-full place-items-center touch:min-h-11 sm:w-56 rounded-lg border border-dashed p-3 text-sm text-muted-foreground hover:bg-muted"
          >
            <span className="flex items-center gap-1">
              <Plus className="size-4" aria-hidden /> Agregar equivalente
            </span>
          </button>
        ) : null}
      </div>
      <Dialog open={linking} onOpenChange={setLinking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agregar equivalente</DialogTitle>
            <DialogDescription>Busca la otra refacción que sirve igual que {part.name}.</DialogDescription>
          </DialogHeader>
          <PartPicker
            id="link-equivalent"
            autoFocus
            onPick={(p) => {
              if (p.id === part.id) return
              link.mutate([part.id, p.id], {
                onSuccess: () => {
                  toast.success('Ahora son equivalentes')
                  setLinking(false)
                },
                onError: (e) => toast.error(readApiError(e).message),
              })
            }}
          />
          <Button variant="outline" onClick={() => setLinking(false)}>
            Cerrar
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  )
}

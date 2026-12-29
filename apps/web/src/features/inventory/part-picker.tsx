import { formatMoney, formatQuantity, type PartSummary } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { partsQueryOptions } from './api'

/**
 * Buscador de refacciones para elegir una (entradas, partidas). Un lector de
 * código de barras escribe el código + Enter: si hay una sola coincidencia, se elige.
 */
export function PartPicker({
  id,
  onPick,
  priceListId,
  vehicleId,
  invalid,
  'aria-invalid': ariaInvalid,
  'aria-describedby': describedBy,
  autoFocus,
  footer,
  defaultText = '',
}: {
  id: string
  onPick: (p: PartSummary) => void
  /** Lista cuyo precio se muestra (la del cliente). */
  priceListId?: string | null
  /** Vehículo de la orden: las que le quedan salen primero con "✓ Le queda". */
  vehicleId?: string
  invalid?: boolean
  /** Los pone `Field` cuando hay error. */
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  autoFocus?: boolean
  /** Algo al final de los resultados (p. ej. "Nueva refacción"). */
  footer?: (q: string) => React.ReactNode
  /** Búsqueda con la que abre. */
  defaultText?: string
}) {
  const [text, setText] = useState(defaultText)
  const [q, setQ] = useState(defaultText)
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])
  const { data, isFetching } = useQuery({
    ...partsQueryOptions({ q: q || undefined, priceListId: priceListId ?? undefined, vehicleId }),
    enabled: q.length > 0,
  })
  const items = q && data ? data.items : []

  function pick(p: PartSummary) {
    onPick(p)
    setText('')
    setQ('')
  }

  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id={id}
          type="search"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="Código, número de parte, nombre…"
          className="pl-9"
          aria-invalid={invalid || ariaInvalid}
          aria-describedby={describedBy}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (items.length === 1 && q === text.trim()) pick(items[0]!)
            }
          }}
        />
      </div>
      {q ? (
        <ul className="max-h-64 overflow-y-auto rounded-md border bg-background text-sm" aria-label="Refacciones encontradas">
          {isFetching && !items.length ? (
            <li className="px-3 py-2 text-muted-foreground">Buscando…</li>
          ) : items.length ? (
            items.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="grid w-full grid-cols-[1fr_auto] gap-x-4 px-3 py-2 text-left hover:bg-muted"
                  onClick={() => pick(p)}
                >
                  <span>
                    {p.fits ? (
                      <span className="mr-2 rounded bg-success/15 px-1.5 py-0.5 text-xs font-medium text-success">✓ Le queda</span>
                    ) : null}
                    <span className="font-medium">{p.name}</span>{' '}
                    <span className="text-muted-foreground">{[p.brand?.name, p.partNumber].filter(Boolean).join(' ')}</span>
                  </span>
                  <span className="text-right tabular-nums">{p.price ? formatMoney(p.price) : null}</span>
                  <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
                  <span className={`text-right text-xs tabular-nums ${Number(p.stock) <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                    Existencia {formatQuantity(p.stock)}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-muted-foreground">Ninguna refacción coincide.</li>
          )}
          {footer ? <li className="border-t">{footer(q)}</li> : null}
        </ul>
      ) : null}
    </div>
  )
}

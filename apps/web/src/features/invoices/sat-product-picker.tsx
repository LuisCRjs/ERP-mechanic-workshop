import type { SatProduct } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { readApiError } from '@/lib/api'
import { satProductsQueryOptions } from './api'

/** Elige la clave del SAT de un renglón. Busca de entrada con su nombre; solo se puede elegir de la lista. */
export function SatProductPicker({
  id,
  description,
  value,
  error,
  onPick,
}: {
  id: string
  description: string
  value: string
  error?: string
  onPick: (key: string) => void
}) {
  const [text, setText] = useState(description)
  const [q, setQ] = useState(description.trim())
  const [picked, setPicked] = useState<SatProduct | null>(null)
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])
  const { data, isFetching, error: failed } = useQuery({ ...satProductsQueryOptions(q), enabled: !value && q.length >= 3 })

  if (value) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
        <div className="min-w-0">
          <p className="font-medium wrap-anywhere">{description}</p>
          <p className="flex items-center gap-1 text-muted-foreground">
            <Check className="size-4 shrink-0 text-success" aria-hidden />
            <span className="font-mono">{value}</span> {picked?.description}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => onPick('')}>
          Cambiar
        </Button>
      </div>
    )
  }
  return (
    <div className="grid gap-2 rounded-md border p-3">
      <Field id={id} label={description} error={error}>
        <Input id={id} type="search" autoComplete="off" placeholder="Busca qué es: filtro, balata, aceite…" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div aria-live="polite" className="text-sm text-muted-foreground">
        {q.length < 3 ? (
          'Escribe al menos 3 letras.'
        ) : failed ? (
          <span className="text-destructive">{readApiError(failed).message}</span>
        ) : isFetching ? (
          'Buscando…'
        ) : data?.length ? (
          <ul className="grid max-h-48 overflow-y-auto" aria-label={`Claves del SAT para ${description}`}>
            {data.slice(0, 20).map((p) => (
              <li key={p.key}>
                <button
                  type="button"
                  className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-foreground hover:bg-muted touch:min-h-11 touch:items-center"
                  onClick={() => {
                    setPicked(p)
                    onPick(p.key)
                  }}
                >
                  <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                  <span className="min-w-0 wrap-anywhere">{p.description}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          'Nada con ese nombre: prueba con una palabra más general.'
        )}
      </div>
    </div>
  )
}

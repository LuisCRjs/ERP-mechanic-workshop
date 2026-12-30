import { useQuery } from '@tanstack/react-query'
import { Check, Search } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { FieldError, LabelText } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { readApiError } from '@/lib/api'
import { type SatCatalog, type SatOption, satOptionsQueryOptions } from './api'

const SUGGESTED = 3

function useSettled(text: string) {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const t = setTimeout(() => setSettled(text), 300)
    return () => clearTimeout(t)
  }, [text])
  return settled.trim()
}

/** La clave con su nombre: "25171713 Almohadillas de discos de freno". */
export function SatKey({ catalog, value }: { catalog: SatCatalog; value: string }) {
  const { data } = useQuery(satOptionsQueryOptions(catalog, value))
  const found = data?.find((o) => o.key === value)
  return (
    <>
      <span className="font-mono">{value}</span>{' '}
      {found?.name ?? (data ? <span className="text-destructive">No está en el catálogo del SAT.</span> : null)}
    </>
  )
}

/**
 * Clave del SAT de una refacción, un servicio o una categoría. Propone las que
 * van con su nombre y se elige con un toque; solo se puede elegir de la lista.
 */
export function SatKeyField({
  id,
  label,
  catalog,
  name = '',
  value,
  fallback,
  error,
  onChange,
}: {
  id: string
  label: string
  catalog: SatCatalog
  /** Cómo se llama lo que se da de alta: de ahí salen las propuestas. */
  name?: string
  value: string
  /** La que se usa si no se elige ninguna, y de dónde sale ("De la categoría"). */
  fallback?: { key: string; from: string } | null
  error?: string
  onChange: (key: string) => void
}) {
  const labelId = useId()
  const [searching, setSearching] = useState(false)
  const [text, setText] = useState('')
  const typed = useSettled(text)
  const named = useSettled(name)
  // Mientras no se escribe otra cosa, se siguen viendo las de su nombre.
  const q = searching && typed ? typed : named
  const enough = catalog === 'unit' || q.length >= 2
  const choosing = !value && (searching || !fallback)
  const { data, isFetching, error: failed } = useQuery({ ...satOptionsQueryOptions(catalog, q), enabled: choosing && enough })
  const options = searching ? data : data?.slice(0, SUGGESTED)

  const pick = (o: SatOption) => {
    setSearching(false)
    setText('')
    onChange(o.key)
  }

  return (
    <div role="group" aria-labelledby={labelId} className="grid min-w-0 gap-2">
      <p id={labelId} className="flex justify-between gap-2 text-sm leading-none font-medium wrap-anywhere">
        <LabelText>{label}</LabelText>
      </p>
      {!choosing ? (
        <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm">
          <p className="flex min-w-0 items-start gap-2">
            {value ? <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : null}
            <span className="min-w-0 wrap-anywhere">
              {value ? null : <span className="text-muted-foreground">{fallback!.from}: </span>}
              <SatKey catalog={catalog} value={value || fallback!.key} />
            </span>
          </p>
          <Button
            id={id}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange('')
              setSearching(true)
            }}
          >
            Cambiar
          </Button>
        </div>
      ) : (
        <div className="grid min-w-0 gap-1 rounded-md border p-2">
          {searching ? (
            <Input
              id={id}
              type="search"
              autoFocus
              autoComplete="off"
              aria-label={`Buscar: ${label}`}
              placeholder={catalog === 'unit' ? 'Pieza, litro, caja…' : 'Filtro, balata, aceite… o la clave'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              // Enter aquí no guarda el formulario.
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            />
          ) : null}
          <div aria-live="polite" className="min-w-0 text-sm text-muted-foreground">
            {!enough ? (
              <p className="px-2 py-1">{searching ? 'Escribe al menos 2 letras.' : 'Escribe el nombre y aquí salen las que le van.'}</p>
            ) : failed ? (
              <p className="px-2 py-1 text-destructive">{readApiError(failed).message}</p>
            ) : options?.length ? (
              <ul className="grid max-h-56 overflow-y-auto" aria-label={`Claves para ${label}`}>
                {options.map((o) => (
                  <li key={o.key}>
                    <button
                      type="button"
                      className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-foreground hover:bg-muted touch:min-h-11 touch:items-center"
                      onClick={() => pick(o)}
                    >
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{o.key}</span>{' '}
                      <span className="min-w-0 wrap-anywhere">{o.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-2 py-1">{isFetching ? 'Buscando…' : 'Nada con ese nombre: prueba con una palabra más general.'}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {searching ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearching(false)
                  setText('')
                }}
              >
                Cerrar
              </Button>
            ) : (
              <Button id={id} type="button" variant="ghost" size="sm" onClick={() => setSearching(true)}>
                <Search aria-hidden /> Buscar otra
              </Button>
            )}
          </div>
        </div>
      )}
      <FieldError id={id}>{error}</FieldError>
    </div>
  )
}

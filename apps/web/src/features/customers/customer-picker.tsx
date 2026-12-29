import { formatPhone } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { customersQueryOptions } from './api'

export type PickedCustomer = { id: string; name: string }

/** Buscador de clientes para elegir uno (p. ej. el dueño de un vehículo). */
export function CustomerPicker({
  id,
  onPick,
  invalid,
  'aria-invalid': ariaInvalid,
  'aria-describedby': describedBy,
}: {
  id: string
  onPick: (c: PickedCustomer) => void
  invalid?: boolean
  /** Los pone `Field` cuando hay error. */
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])
  const { data, isPending } = useQuery({ ...customersQueryOptions({ q: q || undefined }), enabled: q.length > 0 })

  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id={id}
          type="search"
          autoComplete="off"
          placeholder="Nombre o teléfono…"
          className="pl-9"
          aria-invalid={invalid || ariaInvalid}
          aria-describedby={describedBy}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {q ? (
        <ul className="max-h-48 overflow-y-auto rounded-md border text-sm" aria-label="Clientes encontrados">
          {isPending ? (
            <li className="px-3 py-2 text-muted-foreground">Buscando…</li>
          ) : data?.items.length ? (
            data.items.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="flex w-full justify-between gap-4 px-3 py-2 text-left hover:bg-muted"
                  onClick={() => onPick({ id: c.id, name: c.name })}
                >
                  <span className="font-medium">{c.name}</span>
                  <span className="text-muted-foreground tabular-nums">{formatPhone(c.phone)}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-muted-foreground">Ningún cliente coincide.</li>
          )}
        </ul>
      ) : null}
    </div>
  )
}

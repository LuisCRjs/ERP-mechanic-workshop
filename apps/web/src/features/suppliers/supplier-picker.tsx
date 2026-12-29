import type { Supplier } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { suppliersQueryOptions } from './api'
import { SupplierDialog } from './supplier-dialog'

/** Buscador de proveedores activos, con alta rápida si no existe. */
export function SupplierPicker({
  id,
  onPick,
  invalid,
  'aria-invalid': ariaInvalid,
  'aria-describedby': describedBy,
  autoFocus,
}: {
  id: string
  onPick: (s: Supplier) => void
  invalid?: boolean
  /** Los pone `Field` cuando hay error. */
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  autoFocus?: boolean
}) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState<string | null>(null)
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])
  // Estable mientras el diálogo está abierto: el diálogo reinicia el formulario si cambia.
  const defaults = useMemo(() => (creating !== null ? { name: creating } : undefined), [creating])
  const { data, isPending } = useQuery({ ...suppliersQueryOptions({ q: q || undefined }), enabled: q.length > 0 })

  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id={id}
          type="search"
          autoComplete="off"
          placeholder="Nombre, razón social o RFC…"
          className="pl-9"
          aria-invalid={invalid || ariaInvalid}
          aria-describedby={describedBy}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {q ? (
        <ul className="max-h-56 overflow-y-auto rounded-md border bg-background text-sm" aria-label="Proveedores encontrados">
          {isPending ? (
            <li className="px-3 py-2 text-muted-foreground">Buscando…</li>
          ) : (
            data?.items.map((s) => (
              <li key={s.id}>
                <button type="button" className="flex w-full justify-between gap-4 px-3 py-2 text-left hover:bg-muted" onClick={() => onPick(s)}>
                  <span className="font-medium">{s.name}</span>
                  <span className="text-muted-foreground">
                    {s.creditDays ? `Crédito ${s.creditDays} días` : 'Contado'}
                    {s.rfc ? ` · ${s.rfc}` : ''}
                  </span>
                </button>
              </li>
            ))
          )}
          <li>
            <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted" onClick={() => setCreating(q)}>
              <Plus className="size-4" aria-hidden /> Nuevo proveedor “{q}”
            </button>
          </li>
        </ul>
      ) : null}
      <SupplierDialog
        open={creating !== null}
        defaults={defaults}
        onClose={() => setCreating(null)}
        onSaved={(s) => {
          setText('')
          onPick(s)
        }}
      />
    </div>
  )
}

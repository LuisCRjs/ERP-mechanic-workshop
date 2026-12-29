import { formatMoney, formatQuantity, type PartsForVehicleQuery, type Vehicle, vehicleLabel, type VehiclePart, vehiclePartHint, can } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCurrentUser } from '@/features/auth/session'
import { vehiclesQueryOptions } from '@/features/vehicles/api'
import { MakeModelSelect, type PickedModel, YearSelect } from '@/features/vehicles/model-picker'
import { readApiError } from '@/lib/api'
import { categoriesQueryOptions, partsForVehicleQueryOptions, priceListsQueryOptions, useAddApplication } from './api'
import { PartPicker } from './part-picker'

/** El vehículo consultado: un modelo (y año) del catálogo, con un nombre para mostrar. */
type Target = { modelId: string; year: number | null; label: string; vehicleId?: string }

const toTarget = (v: Vehicle): Target => ({ modelId: v.modelId, year: v.year, label: vehicleLabel(v), vehicleId: v.id })

/**
 * Consulta de mostrador y ficha del modelo: eliges el carro (placas o
 * marca/modelo/año) y ves sus refacciones por tipo, con precio y existencia.
 * Desde aquí se agregan piezas al vehículo.
 */
export function LookupPage({ vehicle = null }: { vehicle?: Vehicle | null }) {
  const me = useCurrentUser()
  const canEdit = can(me.role, 'inventory.edit')
  const showPrices = can(me.role, 'prices.see')
  const [mode, setMode] = useState<'plates' | 'model'>('plates')
  const [target, setTarget] = useState<Target | null>(vehicle ? toTarget(vehicle) : null)
  const [categoryId, setCategoryId] = useState('')
  const [priceListId, setPriceListId] = useState('')
  const [adding, setAdding] = useState(false)
  const { data: categories = [] } = useQuery(categoriesQueryOptions)
  const { data: lists = [] } = useQuery(priceListsQueryOptions)

  const query: PartsForVehicleQuery | null = target
    ? {
        ...(target.vehicleId ? { vehicleId: target.vehicleId } : { modelId: target.modelId, year: target.year ?? undefined }),
        categoryId: categoryId || undefined,
        priceListId: priceListId || undefined,
      }
    : null
  const { data: parts = [], isPending } = useQuery({ ...partsForVehicleQueryOptions(query ?? { modelId: '' }), enabled: !!query })

  const groups = new Map<string, VehiclePart[]>()
  for (const p of parts) {
    const key = p.category?.name ?? 'Sin categoría'
    groups.set(key, [...(groups.get(key) ?? []), p])
  }

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Refacciones por vehículo</h1>
        <p className="text-muted-foreground">Elige un vehículo y ve qué refacciones le quedan.</p>
      </div>

      <section className="grid gap-3 rounded-lg border bg-background p-4">
        <div className="flex rounded-md border p-0.5 text-sm" role="radiogroup" aria-label="Buscar vehículo por">
          {(
            [
              ['plates', 'Por placas o cliente'],
              ['model', 'Por marca, modelo y año'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className="flex-1 rounded-sm px-3 py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background touch:min-h-11 aria-checked:bg-primary aria-checked:text-primary-foreground"
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'plates' ? <VehicleSearch onPick={setTarget} /> : <ModelYearPick onPick={setTarget} />}
      </section>

      {target ? (
        <section className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{target.label}</h2>
            <div className="flex flex-wrap gap-2">
              <NativeSelect aria-label="Tipo de pieza" className="w-48" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Todos los tipos</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
              {showPrices && lists.length > 1 ? (
                <NativeSelect aria-label="Lista de precios" className="w-40" value={priceListId} onChange={(e) => setPriceListId(e.target.value)}>
                  <option value="">Precio normal</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </NativeSelect>
              ) : null}
              {canEdit ? (
                <Button onClick={() => setAdding(true)}>
                  <Plus aria-hidden /> Agregar pieza a este vehículo
                </Button>
              ) : null}
            </div>
          </div>
          {isPending ? (
            <p className="text-muted-foreground">Buscando…</p>
          ) : parts.length === 0 ? (
            <p className="rounded-lg border bg-background p-6 text-center text-muted-foreground">
              Todavía no hay refacciones para este vehículo.
            </p>
          ) : (
            [...groups.entries()].map(([name, items]) => (
              <div key={name} className="grid gap-2">
                <h3 className="font-medium">{name}</h3>
                <div className="flex flex-wrap gap-3">
                  {items.map((p) => (
                    <Link
                      key={p.id}
                      to="/parts/$partId"
                      params={{ partId: p.id }}
                      className="grid w-60 gap-0.5 rounded-lg border bg-background p-3 text-sm hover:bg-muted/50 max-sm:w-full"
                    >
                      <span className="font-medium">{[p.brand?.name, p.partNumber].filter(Boolean).join(' ') || p.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {p.name}
                        {vehiclePartHint(p) ? ` · ${vehiclePartHint(p)}` : ''}
                      </span>
                      <span className="flex justify-between">
                        {showPrices && p.price ? <span className="tabular-nums">{formatMoney(p.price)}</span> : <span />}
                        <span className={`text-xs tabular-nums ${Number(p.stock) <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                          {Number(p.stock) <= 0 ? 'Agotada' : `${formatQuantity(p.stock)} en almacén`}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      ) : null}

      {adding && target ? <AddPartToVehicle target={target} onClose={() => setAdding(false)} /> : null}
    </div>
  )
}

/** Busca un vehículo registrado por placas, cliente o modelo. */
function VehicleSearch({ onPick }: { onPick: (t: Target) => void }) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])
  const { data } = useQuery({ ...vehiclesQueryOptions({ q: q || undefined }), enabled: q.length > 0 })
  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="Placas, cliente o modelo"
          placeholder="ABC123D, Juan Pérez, Versa…"
          className="pl-9"
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {q && data ? (
        <ul className="max-h-56 overflow-y-auto rounded-md border text-sm">
          {data.items.length ? (
            data.items.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset touch:min-h-11"
                  onClick={() => {
                    onPick(toTarget(v))
                    setText('')
                  }}
                >
                  <span className="font-medium">{vehicleLabel(v)}</span>
                  <span className="text-muted-foreground">
                    {v.plates ?? 'sin placas'} · {v.customer.name}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-muted-foreground">Ningún vehículo coincide.</li>
          )}
        </ul>
      ) : null}
    </div>
  )
}

function ModelYearPick({ onPick }: { onPick: (t: Target) => void }) {
  const [model, setModel] = useState<PickedModel | null>(null)
  const [year, setYear] = useState<number | null>(null)
  useEffect(() => {
    if (model) onPick({ modelId: model.modelId, year, label: [model.makeName, model.modelName, year].filter(Boolean).join(' ') })
  }, [model, year, onPick])
  return (
    <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
      <MakeModelSelect idPrefix="lookup" onChange={setModel} />
      <YearSelect label="Año" value={year} onChange={setYear} emptyLabel="Cualquier año" />
    </div>
  )
}

/** Liga una refacción al vehículo consultado (por rango de años). */
function AddPartToVehicle({ target, onClose }: { target: Target; onClose: () => void }) {
  const add = useAddApplication()
  const [part, setPart] = useState<{ id: string; label: string } | null>(null)
  const [from, setFrom] = useState<number | null>(target.year)
  const [to, setTo] = useState<number | null>(target.year)

  async function save() {
    if (!part) return
    if (from && to && from > to) return toast.error('El año final debe ser igual o posterior al inicial')
    try {
      await add.mutateAsync({ partId: part.id, data: { modelId: target.modelId, yearFrom: from, yearTo: to, note: null } })
      toast.success(`Guardado: ${part.label} le queda a ${target.label}`)
      onClose()
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agregar pieza a {target.label}</DialogTitle>
          <DialogDescription>Busca la refacción y elige los años en que le queda.</DialogDescription>
        </DialogHeader>
        {part ? (
          <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
            <span className="font-medium">{part.label}</span>
            <Button variant="ghost" size="sm" onClick={() => setPart(null)}>
              Cambiar
            </Button>
          </div>
        ) : (
          <PartPicker
            id="lookup-part"
            autoFocus
            onPick={(p) => setPart({ id: p.id, label: [p.name, p.brand?.name, p.partNumber].filter(Boolean).join(' ') })}
          />
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-sm">
            Desde el año
            <YearSelect label="Año desde" value={from} onChange={setFrom} />
          </label>
          <label className="grid gap-1 text-sm">
            Hasta el año
            <YearSelect label="Año hasta" value={to} onChange={setTo} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!part || add.isPending} onClick={save}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

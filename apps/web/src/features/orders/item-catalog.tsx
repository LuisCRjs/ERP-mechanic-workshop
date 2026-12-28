import { draftSearch, formatMoney, formatQuantity, type OrderItemFormValues, type Part, type PartSummary, type Service, vehiclePartHint } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { customerQueryOptions } from '@/features/customers/api'
import { fetchPart, partsForVehicleQueryOptions } from '@/features/inventory/api'
import { vehicleQueryOptions } from '@/features/vehicles/api'
import { YearSelect } from '@/features/vehicles/model-picker'
import { vehiclePartsQueryOptions } from './api'
import { PartForm } from '@/features/inventory/part-form'
import { PartPicker } from '@/features/inventory/part-picker'
import { servicePriceLabel } from '@/features/services/services-page'
import { servicesQueryOptions } from '@/features/services/api'
import { workshopQueryOptions } from '@/features/workshop/api'

/** "Filtro de aceite Gonher GP-153" */
export const partDescription = (p: Pick<PartSummary, 'name' | 'partNumber' | 'brand'>) =>
  [p.name, p.brand?.name, p.partNumber].filter(Boolean).join(' ')

/** Aplicación a guardar al agregar la partida ("le queda a este carro"). */
export type PendingFit = { partId: string; modelId: string; yearFrom: number | null; yearTo: number | null } | null

/**
 * Refacción de la partida: se elige del catálogo (obligatorio). Llena la
 * descripción y el precio de la lista del cliente; ambos se pueden ajustar.
 * Muestra lo que le queda al vehículo y lo que se le puso antes; si se elige
 * una que no estaba ligada al vehículo, ofrece guardarlo.
 */
export function CatalogPart({
  orderId,
  customerId,
  vehicleId,
  onFitChange,
  requested,
}: {
  orderId: string
  customerId: string
  vehicleId: string
  onFitChange: (fit: PendingFit) => void
  /** Lo que pidió el mecánico ("Filtro de aceite"): se busca de entrada y se respeta su cantidad. */
  requested?: string
}) {
  const {
    watch,
    setValue,
    clearErrors,
    formState: { errors },
  } = useFormContext<OrderItemFormValues>()
  const { data: customer } = useQuery(customerQueryOptions(customerId))
  const { data: vehicle } = useQuery(vehicleQueryOptions(vehicleId))
  const priceListId = customer?.priceListId ?? null
  const { data: forVehicle = [] } = useQuery({ ...partsForVehicleQueryOptions({ vehicleId, priceListId: priceListId ?? undefined }), enabled: !!customer })
  const { data: history = [] } = useQuery(vehiclePartsQueryOptions(orderId))
  const partId = watch('partId')
  const [picked, setPicked] = useState<{ code: string; stock: string; fits: boolean } | null>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const [saveFit, setSaveFit] = useState(true)
  const [years, setYears] = useState<{ from: number | null; to: number | null }>({ from: null, to: null })
  const fitIds = new Set(forVehicle.map((p) => p.id))

  // Avisa a la partida si al guardarla hay que ligar la refacción con el vehículo.
  useEffect(() => {
    onFitChange(partId && picked && !picked.fits && saveFit && vehicle ? { partId, modelId: vehicle.modelId, yearFrom: years.from, yearTo: years.to } : null)
  }, [partId, picked, saveFit, vehicle, years, onFitChange])

  function pick(p: PartSummary, quantity?: string) {
    setValue('partId', p.id)
    setValue('description', partDescription(p))
    if (p.price) setValue('unitPrice', p.price)
    if (quantity && !requested) setValue('quantity', quantity)
    const fits = p.fits ?? fitIds.has(p.id)
    setPicked({ code: p.code, stock: p.stock, fits })
    setYears({ from: vehicle?.year ?? null, to: vehicle?.year ?? null })
    clearErrors(['partId', 'description', 'unitPrice'])
  }

  async function pickById(id: string, quantity: string) {
    const part = await fetchPart(id)
    const price = part.prices.find((x) => x.priceListId === priceListId)?.price ?? part.price
    pick({ ...part, price }, quantity)
  }

  function created(p: Part) {
    const price = p.prices.find((x) => x.priceListId === priceListId)?.price ?? p.price
    pick({ ...p, price })
    setCreating(null)
  }

  // Si no cambió la búsqueda propuesta, la nueva se llama como la pidió el mecánico.
  const newName = (q: string) => (requested && q === draftSearch(requested) ? requested : q)
  const vehicleName = vehicle ? `${vehicle.make} ${vehicle.model}` : 'este vehículo'

  return (
    <div className="grid gap-2">
      <label htmlFor="item-part" className="text-sm font-medium">
        Refacción del catálogo
      </label>
      {partId ? (
        <div className="grid gap-2 rounded-md border bg-background px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-success" aria-hidden />
              {picked ? (
                <>
                  <span className="font-mono text-xs">{picked.code}</span>
                  <span className={Number(picked.stock) <= 0 ? 'text-destructive' : 'text-muted-foreground'}>
                    Existencia {formatQuantity(picked.stock)}
                  </span>
                  {picked.fits ? <span className="text-success">✓ Le queda a {vehicleName}</span> : null}
                </>
              ) : (
                'Elegida del catálogo'
              )}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setValue('partId', null)}>
              Cambiar
            </Button>
          </div>
          {picked && !picked.fits && vehicle ? (
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={saveFit} onChange={(e) => setSaveFit(e.target.checked)} />
                Guardar que le queda al <span className="font-medium">{vehicleName}</span>
              </label>
              {saveFit ? (
                <span className="flex items-center gap-1">
                  años
                  <YearSelect label="Año desde" value={years.from} onChange={(y) => setYears((v) => ({ ...v, from: y }))} />
                  a
                  <YearSelect label="Año hasta" value={years.to} onChange={(y) => setYears((v) => ({ ...v, to: y }))} />
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : !customer ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : (
        <>
          <PartPicker
            id="item-part"
            autoFocus
            defaultText={requested && draftSearch(requested)}
            priceListId={priceListId}
            vehicleId={vehicleId}
            invalid={!!errors.partId}
            onPick={(p) => pick(p)}
            footer={(q) => (
              <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted" onClick={() => setCreating(newName(q))}>
                <Plus className="size-4" aria-hidden /> Nueva refacción “{newName(q)}”
              </button>
            )}
          />
          {history.length ? (
            <SuggestionRow title={`Se le puso antes a este ${vehicleName}`}>
              {history.slice(0, 8).map((h) => (
                <Chip key={h.partId} onClick={() => pickById(h.partId, h.quantity)} title={`OS-${String(h.orderNumber).padStart(6, '0')}`}>
                  <span className="font-medium">{h.description}</span>{' '}
                  <span className="text-muted-foreground">
                    × {formatQuantity(h.quantity)} · {dateShort.format(h.date)}
                  </span>
                </Chip>
              ))}
            </SuggestionRow>
          ) : null}
          {forVehicle.length ? (
            <SuggestionRow title={`Le quedan o se le han puesto al ${vehicleName}${vehicle?.year ? ` ${vehicle.year}` : ''}`}>
              {forVehicle.slice(0, 12).map((p) => (
                <Chip key={p.id} onClick={() => pick({ ...p, fits: true })} title={vehiclePartHint(p) || undefined}>
                  <span className="font-medium">{[p.brand?.name, p.partNumber].filter(Boolean).join(' ') || p.name}</span>{' '}
                  <span className="text-muted-foreground">
                    {p.name}
                    {vehiclePartHint(p) ? ` · ${vehiclePartHint(p)}` : ''}
                  </span>{' '}
                  {p.price ? <span className="tabular-nums">{formatMoney(p.price)}</span> : null}
                  <span className={`ml-1 text-xs ${Number(p.stock) <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                    ({formatQuantity(p.stock)})
                  </span>
                </Chip>
              ))}
            </SuggestionRow>
          ) : null}
        </>
      )}
      {errors.partId ? <p className="text-sm text-destructive">{errors.partId.message}</p> : null}

      <Dialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Nueva refacción</DialogTitle>
            <DialogDescription>Llena lo básico; lo demás puede esperar.</DialogDescription>
          </DialogHeader>
          {creating !== null ? <PartForm compact defaultName={creating} onSaved={created} onCancel={() => setCreating(null)} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

const dateShort = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })

function SuggestionRow({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs text-muted-foreground">{title}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function Chip({ onClick, title, children }: { onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={title} className="rounded-md border bg-background px-3 py-1.5 text-left text-sm hover:bg-muted">
      {children}
    </button>
  )
}

/** Mano de obra: opcionalmente se toma un servicio del catálogo (precio fijo u horas × tarifa). */
export function CatalogService() {
  const { watch, setValue, clearErrors } = useFormContext<OrderItemFormValues>()
  const { data: workshop } = useQuery(workshopQueryOptions)
  const serviceId = watch('serviceId')
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])
  const { data } = useQuery({ ...servicesQueryOptions({ q: q || undefined }), enabled: q.length > 0 })

  function pick(s: Service) {
    setValue('serviceId', s.id)
    setValue('description', s.name)
    setValue('laborMode', s.laborMode)
    if (s.laborMode === 'fixed') {
      setValue('quantity', '1')
      if (s.price) setValue('unitPrice', s.price)
    } else {
      setValue('quantity', s.hours ?? '1')
      if (workshop) setValue('unitPrice', workshop.laborRate)
    }
    clearErrors()
    setText('')
    setQ('')
  }

  if (serviceId) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-sm">
        <span className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-success" aria-hidden /> Servicio del catálogo
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => setValue('serviceId', null)}>
          Quitar
        </Button>
      </div>
    )
  }

  return (
    <div className="grid gap-2">
      <label htmlFor="item-service" className="text-sm font-medium">
        Servicio del catálogo (opcional)
      </label>
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="item-service"
          type="search"
          autoComplete="off"
          placeholder="Alineación, afinación…"
          className="pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {q && data ? (
        <ul className="max-h-48 overflow-y-auto rounded-md border bg-background text-sm" aria-label="Servicios encontrados">
          {data.items.length ? (
            data.items.map((s) => (
              <li key={s.id}>
                <button type="button" className="flex w-full justify-between gap-4 px-3 py-2 text-left hover:bg-muted" onClick={() => pick(s)}>
                  <span className="font-medium">{s.name}</span>
                  <span className="text-muted-foreground tabular-nums">{servicePriceLabel(s)}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-muted-foreground">No encontramos ese servicio. Escríbelo abajo.</li>
          )}
        </ul>
      ) : null}
    </div>
  )
}

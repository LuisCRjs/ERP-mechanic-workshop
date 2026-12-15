import { formatMoney, formatQuantity, type OrderItemFormValues, type Part, type PartSummary, type Service } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { customerQueryOptions } from '@/features/customers/api'
import { partsForVehicleQueryOptions } from '@/features/inventory/api'
import { PartForm } from '@/features/inventory/part-form'
import { PartPicker } from '@/features/inventory/part-picker'
import { servicePriceLabel } from '@/features/services/services-page'
import { servicesQueryOptions } from '@/features/services/api'
import { workshopQueryOptions } from '@/features/workshop/api'

/** "Filtro de aceite Gonher GP-153" */
const partDescription = (p: Pick<PartSummary, 'name' | 'partNumber' | 'brand'>) =>
  [p.name, p.brand?.name, p.partNumber].filter(Boolean).join(' ')

/**
 * Refacción de la partida: se elige del catálogo (obligatorio). Llena la
 * descripción y el precio de la lista del cliente; ambos se pueden ajustar.
 * Si no existe, se da de alta ahí mismo.
 */
export function CatalogPart({ customerId, vehicleId }: { customerId: string; vehicleId: string }) {
  const {
    watch,
    setValue,
    clearErrors,
    formState: { errors },
  } = useFormContext<OrderItemFormValues>()
  const { data: customer } = useQuery(customerQueryOptions(customerId))
  const priceListId = customer?.priceListId ?? null
  const { data: forVehicle = [] } = useQuery({ ...partsForVehicleQueryOptions(vehicleId, priceListId), enabled: !!customer })
  const partId = watch('partId')
  const [picked, setPicked] = useState<{ code: string; stock: string } | null>(null)
  const [creating, setCreating] = useState<string | null>(null)

  function pick(p: PartSummary) {
    setValue('partId', p.id)
    setValue('description', partDescription(p))
    if (p.price) setValue('unitPrice', p.price)
    setPicked({ code: p.code, stock: p.stock })
    clearErrors(['partId', 'description', 'unitPrice'])
  }

  function created(p: Part) {
    const price = p.prices.find((x) => x.priceListId === priceListId)?.price ?? p.price
    pick({ ...p, price })
    setCreating(null)
  }

  return (
    <div className="grid gap-2">
      <label htmlFor="item-part" className="text-sm font-medium">
        Refacción del catálogo
      </label>
      {partId ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-sm">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-green-600" aria-hidden />
            {picked ? (
              <>
                <span className="font-mono text-xs">{picked.code}</span>
                <span className={Number(picked.stock) <= 0 ? 'text-destructive' : 'text-muted-foreground'}>
                  Existencia {formatQuantity(picked.stock)}
                </span>
              </>
            ) : (
              'Elegida del catálogo'
            )}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setValue('partId', null)}>
            Cambiar
          </Button>
        </div>
      ) : (
        <PartPicker
          id="item-part"
          autoFocus
          priceListId={priceListId}
          invalid={!!errors.partId}
          onPick={pick}
          footer={(q) => (
            <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted" onClick={() => setCreating(q)}>
              <Plus className="size-4" aria-hidden /> Nueva refacción “{q}”
            </button>
          )}
        />
      )}
      {!partId && forVehicle.length ? (
        <div className="grid gap-1">
          <span className="text-xs text-muted-foreground">Para este vehículo</span>
          <ul className="flex flex-wrap gap-2" aria-label="Refacciones para este vehículo">
            {forVehicle.slice(0, 12).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => pick(p)}
                  className="rounded-md border bg-background px-3 py-1.5 text-left text-sm hover:bg-muted"
                  title={p.fit === 'equivalent' ? 'Equivalente' : (p.note ?? undefined)}
                >
                  <span className="font-medium">{[p.brand?.name, p.partNumber].filter(Boolean).join(' ') || p.name}</span>{' '}
                  <span className="text-muted-foreground">
                    {p.name}
                    {p.fit === 'equivalent' ? ' · equivalente' : p.note ? ` · ${p.note}` : ''}
                  </span>{' '}
                  {p.price ? <span className="tabular-nums">{formatMoney(p.price)}</span> : null}
                  <span className={`ml-1 text-xs ${Number(p.stock) <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                    ({formatQuantity(p.stock)})
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {errors.partId ? <p className="text-sm text-destructive">{errors.partId.message}</p> : null}

      <Dialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Nueva refacción</DialogTitle>
            <DialogDescription>Alta rápida; los demás datos se completan después en Refacciones.</DialogDescription>
          </DialogHeader>
          {creating !== null ? <PartForm compact defaultName={creating} onSaved={created} onCancel={() => setCreating(null)} /> : null}
        </DialogContent>
      </Dialog>
    </div>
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
          <CheckCircle2 className="size-4 text-green-600" aria-hidden /> Servicio del catálogo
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
            <li className="px-3 py-2 text-muted-foreground">Ningún servicio coincide; escríbelo abajo.</li>
          )}
        </ul>
      ) : null}
    </div>
  )
}

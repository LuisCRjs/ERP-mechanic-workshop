import { type Customer, formatPhone, type OrderFormValues, type Vehicle, vehicleLabel } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Car, Plus, Search, User, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { get, useFormContext } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { customersQueryOptions } from '@/features/customers/api'
import { CustomerFields } from '@/features/customers/customer-fields'
import { CustomerPicker, type PickedCustomer } from '@/features/customers/customer-picker'
import { vehiclesQueryOptions } from '@/features/vehicles/api'
import { VehicleFields } from '@/features/vehicles/vehicle-fields'

export type PickedVehicle = Pick<Vehicle, 'id' | 'make' | 'model' | 'year' | 'plates' | 'customerId'> & {
  customer: { id: string; name: string; phone?: string }
}

const emptyVehicle = {
  plates: '',
  vin: '',
  unitNumber: '',
  make: '',
  model: '',
  year: '',
  color: '',
  engine: '',
  notes: '',
}
const emptyCustomer = { name: '', phone: '', email: '', rfc: '', address: '', notes: '' }

type Mode = 'search' | 'selected' | 'new'

const errorMessage = (errors: object, path: string) => (get(errors, path) as { message?: string } | undefined)?.message

/**
 * Sección "Vehículo" de la recepción. Llena `vehicle` en el formulario:
 * un vehículo registrado (`existing`) o uno nuevo (`new`) con su dueño, que a su
 * vez puede ser un cliente registrado o uno nuevo.
 */
export function VehicleSection({
  selected,
  onSelect,
}: {
  selected: PickedVehicle | null
  onSelect: (v: PickedVehicle | null) => void
}) {
  const {
    setValue,
    clearErrors,
    formState: { errors },
  } = useFormContext<OrderFormValues>()
  const [mode, setMode] = useState<Mode>(selected ? 'selected' : 'search')
  /** Dueño del vehículo nuevo: registrado (elegido) o null mientras se busca / se da de alta. */
  const [owner, setOwner] = useState<PickedCustomer | null>(null)
  const [ownerIsNew, setOwnerIsNew] = useState(false)

  function pickVehicle(v: PickedVehicle) {
    onSelect(v)
    setMode('selected')
    setValue('vehicle', { mode: 'existing', id: v.id })
    clearErrors('vehicle')
  }

  function startSearch() {
    onSelect(null)
    setMode('search')
    setValue('vehicle', { mode: 'existing', id: '' })
  }

  /** Alta de vehículo; si viene `forCustomer`, ya con su dueño. */
  function startNew(forCustomer?: PickedCustomer) {
    onSelect(null)
    setMode('new')
    setOwner(forCustomer ?? null)
    setOwnerIsNew(false)
    setValue('vehicle', {
      mode: 'new',
      data: { ...emptyVehicle, owner: { mode: 'existing', id: forCustomer?.id ?? '' } },
    })
    clearErrors('vehicle')
  }

  function pickOwner(c: PickedCustomer) {
    setOwner(c)
    setOwnerIsNew(false)
    setValue('vehicle.data.owner', { mode: 'existing', id: c.id })
    clearErrors('vehicle.data.owner')
  }

  function newOwner() {
    setOwner(null)
    setOwnerIsNew(true)
    setValue('vehicle.data.owner', { mode: 'new', data: emptyCustomer })
    clearErrors('vehicle.data.owner')
  }

  function searchOwner() {
    setOwner(null)
    setOwnerIsNew(false)
    setValue('vehicle.data.owner', { mode: 'existing', id: '' })
  }

  if (mode === 'selected' && selected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/40 px-4 py-3">
        <div className="flex items-center gap-3">
          <Car className="size-5 text-muted-foreground" aria-hidden />
          <div>
            <div className="font-medium">
              {vehicleLabel(selected)}
              {selected.plates ? <span className="ml-2 font-mono text-muted-foreground">{selected.plates}</span> : null}
            </div>
            <div className="text-sm text-muted-foreground">
              {selected.customer.name}
              {selected.customer.phone ? ` · ${formatPhone(selected.customer.phone)}` : null}
            </div>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={startSearch}>
          Cambiar vehículo
        </Button>
      </div>
    )
  }

  if (mode === 'new') {
    const ownerError = errorMessage(errors, 'vehicle.data.owner.id')
    return (
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">Vehículo nuevo</p>
          <Button type="button" variant="ghost" size="sm" onClick={startSearch}>
            <Search aria-hidden /> Buscar uno registrado
          </Button>
        </div>
        <VehicleFields prefix="vehicle.data." autoFocus />

        <div className="grid gap-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="owner-search">Dueño</Label>
            {ownerIsNew ? (
              <Button type="button" variant="ghost" size="sm" onClick={searchOwner}>
                <Search aria-hidden /> Elegir un cliente registrado
              </Button>
            ) : null}
          </div>
          {ownerIsNew ? (
            <>
              <p className="text-sm text-muted-foreground">Cliente nuevo: se da de alta junto con el vehículo y la orden.</p>
              <CustomerFields prefix="vehicle.data.owner.data." />
            </>
          ) : owner ? (
            <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5">
              <span className="flex items-center gap-2 font-medium">
                <User className="size-4 text-muted-foreground" aria-hidden />
                {owner.name}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={searchOwner}>
                Cambiar
              </Button>
            </div>
          ) : (
            <div className="grid gap-2">
              <CustomerPicker id="owner-search" onPick={pickOwner} invalid={!!ownerError} />
              <div>
                <Button type="button" variant="outline" size="sm" onClick={newOwner}>
                  <UserPlus aria-hidden /> El dueño no está registrado: nuevo cliente
                </Button>
              </div>
            </div>
          )}
          {ownerError && !ownerIsNew ? <p className="text-sm text-destructive">{ownerError}</p> : null}
        </div>
      </div>
    )
  }

  return (
    <ReceptionSearch
      error={errorMessage(errors, 'vehicle.id') ?? errorMessage(errors, 'vehicle')}
      onPickVehicle={pickVehicle}
      onNewVehicle={startNew}
    />
  )
}

/**
 * Buscador único: vehículos (placas, VIN, marca, modelo) y clientes (nombre,
 * teléfono). Al elegir un cliente se muestran sus vehículos.
 */
function ReceptionSearch({
  error,
  onPickVehicle,
  onNewVehicle,
}: {
  error?: string
  onPickVehicle: (v: PickedVehicle) => void
  onNewVehicle: (forCustomer?: PickedCustomer) => void
}) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [customer, setCustomer] = useState<Customer | null>(null)
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])

  const vehicles = useQuery({ ...vehiclesQueryOptions({ q: q || undefined }), enabled: q.length > 0 && !customer })
  const customers = useQuery({ ...customersQueryOptions({ q: q || undefined }), enabled: q.length > 0 && !customer })
  const ofCustomer = useQuery({
    ...vehiclesQueryOptions({ customerId: customer?.id }),
    enabled: !!customer,
  })

  if (customer) {
    const items = (ofCustomer.data?.items ?? []).filter((v) => v.customerId === customer.id)
    return (
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm">
            Vehículos de <span className="font-medium">{customer.name}</span>
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setCustomer(null)}>
            Volver a la búsqueda
          </Button>
        </div>
        <ul className="divide-y rounded-md border text-sm" aria-label={`Vehículos de ${customer.name}`}>
          {ofCustomer.isPending ? (
            <li className="px-3 py-2 text-muted-foreground">Cargando…</li>
          ) : items.length === 0 ? (
            <li className="px-3 py-2 text-muted-foreground">Este cliente todavía no tiene vehículos.</li>
          ) : (
            items.map((v) => <VehicleOption key={v.id} vehicle={v} showOwner={false} onPick={onPickVehicle} />)
          )}
        </ul>
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => onNewVehicle(customer)}>
            <Plus aria-hidden /> Nuevo vehículo para {customer.name}
          </Button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    )
  }

  const loading = vehicles.isPending || customers.isPending
  const vehicleItems = vehicles.data?.items ?? []
  const customerItems = customers.data?.items ?? []

  return (
    <div className="grid gap-3">
      <Label htmlFor="reception-search">Buscar vehículo o cliente</Label>
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="reception-search"
          type="search"
          autoComplete="off"
          autoFocus
          placeholder="Placas, VIN, marca, modelo, nombre o teléfono del cliente…"
          className="pl-9"
          aria-invalid={!!error}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {q ? (
        loading ? (
          <p className="px-1 text-sm text-muted-foreground">Buscando…</p>
        ) : vehicleItems.length === 0 && customerItems.length === 0 ? (
          <p className="px-1 text-sm text-muted-foreground">Ningún vehículo ni cliente coincide con “{q}”.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <ResultGroup title="Vehículos" empty="Ningún vehículo coincide.">
              {vehicleItems.map((v) => (
                <VehicleOption key={v.id} vehicle={v} showOwner onPick={onPickVehicle} />
              ))}
            </ResultGroup>
            <ResultGroup title="Clientes" empty="Ningún cliente coincide.">
              {customerItems.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="flex w-full justify-between gap-4 px-3 py-2 text-left hover:bg-muted"
                    onClick={() => setCustomer(c)}
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="text-muted-foreground tabular-nums">{formatPhone(c.phone)}</span>
                  </button>
                </li>
              ))}
            </ResultGroup>
          </div>
        )
      ) : null}
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => onNewVehicle()}>
          <Plus aria-hidden /> El vehículo no está registrado: dar de alta
        </Button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}

function ResultGroup({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div className="grid content-start gap-1">
      <p className="px-1 text-xs font-medium text-muted-foreground uppercase">{title}</p>
      <ul className="max-h-64 divide-y overflow-y-auto rounded-md border text-sm" aria-label={title}>
        {children.length ? children : <li className="px-3 py-2 text-muted-foreground">{empty}</li>}
      </ul>
    </div>
  )
}

function VehicleOption({
  vehicle: v,
  showOwner,
  onPick,
}: {
  vehicle: Vehicle
  showOwner: boolean
  onPick: (v: PickedVehicle) => void
}) {
  return (
    <li>
      <button
        type="button"
        className="flex w-full justify-between gap-4 px-3 py-2 text-left hover:bg-muted"
        onClick={() => onPick(v)}
      >
        <span>
          <span className="font-medium">{vehicleLabel(v)}</span>
          {v.plates ? <span className="ml-2 font-mono text-muted-foreground">{v.plates}</span> : null}
        </span>
        {showOwner ? <span className="text-muted-foreground">{v.customer.name}</span> : null}
      </button>
    </li>
  )
}

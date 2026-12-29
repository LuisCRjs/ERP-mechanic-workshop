import { type Customer, formatPhone, type OrderFormValues, type Vehicle, vehicleLabel } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Plus, Search, User, UserPlus } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { get, useFormContext } from 'react-hook-form'
import { errorProps, FieldError } from '@/components/field'
import { FormPart } from '@/components/form-page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { customersQueryOptions } from '@/features/customers/api'
import { CustomerFields } from '@/features/customers/customer-fields'
import { CustomerPicker, type PickedCustomer } from '@/features/customers/customer-picker'
import { vehiclesQueryOptions } from '@/features/vehicles/api'
import { VehicleFields } from '@/features/vehicles/vehicle-fields'
import { StepTitle, VehicleFacts } from './vehicle-facts'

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
 * Primer paso de la recepción: el vehículo. Llena `vehicle` en el formulario:
 * un vehículo registrado (`existing`) o uno nuevo (`new`) con su dueño, que a su
 * vez puede ser un cliente registrado o uno nuevo.
 */
export function VehicleSection({
  selected,
  onSelect,
  lastMileage,
  children,
}: {
  selected: PickedVehicle | null
  onSelect: (v: PickedVehicle | null) => void
  /** Kilometraje de su última visita. */
  lastMileage?: number | null
  /** Debajo del vehículo elegido (sus órdenes anteriores). */
  children?: ReactNode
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
    setValue('vehicle', { mode: 'existing', id: v.id }, { shouldDirty: true })
    clearErrors('vehicle')
  }

  function startSearch() {
    onSelect(null)
    setMode('search')
    setValue('vehicle', { mode: 'existing', id: '' }, { shouldDirty: true })
  }

  /** Alta de vehículo; si viene `forCustomer`, ya con su dueño. */
  function startNew(forCustomer?: PickedCustomer) {
    onSelect(null)
    setMode('new')
    setOwner(forCustomer ?? null)
    setOwnerIsNew(false)
    setValue(
      'vehicle',
      { mode: 'new', data: { ...emptyVehicle, owner: { mode: 'existing', id: forCustomer?.id ?? '' } } },
      { shouldDirty: true },
    )
    clearErrors('vehicle')
  }

  function pickOwner(c: PickedCustomer) {
    setOwner(c)
    setOwnerIsNew(false)
    setValue('vehicle.data.owner', { mode: 'existing', id: c.id }, { shouldDirty: true })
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
      <FormPart
        title={<StepTitle step={1}>Vehículo</StepTitle>}
        action={
          <Button type="button" variant="outline" onClick={startSearch}>
            Cambiar vehículo
          </Button>
        }
      >
        <VehicleFacts vehicle={selected} customer={selected.customer} lastMileage={lastMileage} />
        {children}
      </FormPart>
    )
  }

  if (mode === 'new') {
    const ownerError = errorMessage(errors, 'vehicle.data.owner.id')
    return (
      <>
        <FormPart
          title={<StepTitle step={1}>Vehículo nuevo</StepTitle>}
          action={
            <Button type="button" variant="outline" onClick={startSearch}>
              <Search aria-hidden /> Buscar uno registrado
            </Button>
          }
        >
          <VehicleFields prefix="vehicle.data." autoFocus brief />
        </FormPart>
        <FormPart
          title={ownerIsNew ? 'Dueño nuevo' : 'Dueño'}
          action={
            ownerIsNew ? (
              <Button type="button" variant="outline" onClick={searchOwner}>
                <Search aria-hidden /> Elegir uno registrado
              </Button>
            ) : owner ? (
              <Button type="button" variant="outline" onClick={searchOwner}>
                Cambiar
              </Button>
            ) : null
          }
        >
          {ownerIsNew ? (
            <CustomerFields prefix="vehicle.data.owner.data." brief />
          ) : owner ? (
            <p className="flex items-center gap-2 font-semibold">
              <User className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {owner.name}
            </p>
          ) : (
            <div className="grid gap-3">
              <div className="grid gap-2">
                <Label htmlFor="owner-search">Buscar cliente</Label>
                <CustomerPicker id="owner-search" onPick={pickOwner} {...errorProps('owner-search', ownerError)} />
                <FieldError id="owner-search">{ownerError}</FieldError>
              </div>
              <Button type="button" variant="outline" className="max-sm:w-full sm:justify-self-start" onClick={newOwner}>
                <UserPlus aria-hidden /> Dar de alta un cliente
              </Button>
            </div>
          )}
        </FormPart>
      </>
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
      <FormPart
        title={<StepTitle step={1}>Vehículo</StepTitle>}
        action={
          <Button type="button" variant="ghost" onClick={() => setCustomer(null)}>
            Volver a la búsqueda
          </Button>
        }
      >
        <p className="text-sm">
          Vehículos de <span className="font-semibold">{customer.name}</span>
        </p>
        <ul className="divide-y overflow-hidden rounded-md border text-sm" aria-label={`Vehículos de ${customer.name}`}>
          {ofCustomer.isPending ? (
            <li className="px-3 py-2 text-muted-foreground">Cargando…</li>
          ) : items.length === 0 ? (
            <li className="px-3 py-2 text-muted-foreground">Este cliente todavía no tiene vehículos.</li>
          ) : (
            items.map((v) => <VehicleOption key={v.id} vehicle={v} showOwner={false} onPick={onPickVehicle} />)
          )}
        </ul>
        <Button type="button" variant="outline" className="h-auto min-h-9 whitespace-normal max-sm:w-full sm:justify-self-start touch:min-h-11" onClick={() => onNewVehicle(customer)}>
          <Plus aria-hidden /> Nuevo vehículo para {customer.name}
        </Button>
        <FieldError id="reception-search">{error}</FieldError>
      </FormPart>
    )
  }

  const loading = vehicles.isPending || customers.isPending
  const vehicleItems = vehicles.data?.items ?? []
  const customerItems = customers.data?.items ?? []

  return (
    <FormPart title={<StepTitle step={1}>Vehículo</StepTitle>}>
      <div className="grid gap-2">
      <Label htmlFor="reception-search">Buscar vehículo o cliente</Label>
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="reception-search"
          type="search"
          autoComplete="off"
          autoFocus
          placeholder="Placas, modelo, nombre o teléfono"
          className="pl-9"
          {...errorProps('reception-search', error)}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <FieldError id="reception-search">{error}</FieldError>
      </div>
      {q ? (
        loading ? (
          <p className="px-1 text-sm text-muted-foreground">Buscando…</p>
        ) : vehicleItems.length === 0 && customerItems.length === 0 ? (
          <p className="px-1 text-sm text-muted-foreground">Ningún vehículo ni cliente coincide con “{q}”.</p>
        ) : (
          <div className="grid gap-3">
            {vehicleItems.length ? (
              <ResultGroup title="Vehículos">
                {vehicleItems.map((v) => (
                  <VehicleOption key={v.id} vehicle={v} showOwner onPick={onPickVehicle} />
                ))}
              </ResultGroup>
            ) : null}
            {customerItems.length ? (
              <ResultGroup title="Clientes">
                {customerItems.map((c) => (
                  <li key={c.id}>
                    <Option onClick={() => setCustomer(c)} title={c.name} detail={formatPhone(c.phone)} />
                  </li>
                ))}
              </ResultGroup>
            ) : null}
          </div>
        )
      ) : null}
      <Button type="button" variant="outline" className="max-sm:w-full sm:justify-self-start" onClick={() => onNewVehicle()}>
        <Plus aria-hidden /> Dar de alta un vehículo
      </Button>
    </FormPart>
  )
}

function ResultGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <p className="text-sm text-muted-foreground">{title}</p>
      <ul className="max-h-72 divide-y overflow-y-auto rounded-md border text-sm" aria-label={title}>
        {children}
      </ul>
    </div>
  )
}

/** Resultado que se elige con un toque: el dato principal arriba y su detalle abajo. */
function Option({ onClick, title, detail }: { onClick: () => void; title: ReactNode; detail?: ReactNode }) {
  return (
    <button
      type="button"
      className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={onClick}
    >
      <span className="grid min-w-0">
        <span className="font-semibold">{title}</span>
        {detail ? <span className="text-muted-foreground">{detail}</span> : null}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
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
      <Option
        onClick={() => onPick(v)}
        title={
          <>
            {vehicleLabel(v)}
            {v.plates ? <span className="ml-2 font-mono font-normal text-muted-foreground">{v.plates}</span> : null}
          </>
        }
        detail={showOwner ? v.customer.name : undefined}
      />
    </li>
  )
}

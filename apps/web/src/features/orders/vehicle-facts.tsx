import { formatPhone, vehicleLabel } from '@erp/shared'
import type { ReactNode } from 'react'
import { formatMileage } from './format'

/** Título numerado de un paso de la recepción. */
export function StepTitle({ step, children }: { step: number; children: ReactNode }) {
  return (
    <>
      <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{step}</span>
      {children}
    </>
  )
}

/** El vehículo y su cliente, separados, como en el encabezado de la orden. */
export function VehicleFacts({
  vehicle,
  customer,
  lastMileage,
}: {
  vehicle: { make: string; model: string; year: number | null; plates: string | null }
  customer: { name: string; phone?: string }
  lastMileage?: number | null
}) {
  return (
    <div className="grid gap-4 text-sm sm:grid-cols-2">
      <div className="grid content-start gap-1">
        <span className="text-muted-foreground">Vehículo</span>
        <span className="text-base font-semibold">{vehicleLabel(vehicle)}</span>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {vehicle.plates ? (
            <>
              <dt className="text-muted-foreground">Placas</dt>
              <dd className="font-mono">{vehicle.plates}</dd>
            </>
          ) : null}
          {lastMileage != null ? (
            <>
              <dt className="text-muted-foreground">Última visita</dt>
              <dd className="tabular-nums">{formatMileage(lastMileage)}</dd>
            </>
          ) : null}
        </dl>
      </div>
      <div className="grid content-start gap-1 max-sm:border-t max-sm:pt-4">
        <span className="text-muted-foreground">Cliente</span>
        <span className="text-base font-semibold">{customer.name}</span>
        {customer.phone ? <span className="tabular-nums">{formatPhone(customer.phone)}</span> : null}
      </div>
    </div>
  )
}

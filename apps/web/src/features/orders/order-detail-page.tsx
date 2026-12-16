import {
  BELONGING_LABELS,
  BELONGINGS,
  FUEL_LEVEL_LABELS,
  formatOrderNumber,
  formatPhone,
  isOrderEditable,
  isQuoteEditable,
  ORDER_STATUS_LABELS,
  type OrderDetail,
  vehicleLabel,
} from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { ArrowLeft, Ban, Check, Pencil, X } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateTime, formatMileage } from './format'
import { CollapsibleSection, receptionSummary } from './reception-details'
import { PaymentsSection } from '@/features/payments/payments-section'
import { OrderHistory } from './order-history'
import { QuoteSection } from './quote-section'
import { OrderStatusBadge } from './status-badge'
import { StatusBar } from './status-bar'

const dash = <span className="text-muted-foreground">—</span>

function Details({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="whitespace-pre-line">{value || dash}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Detalle de la orden de servicio: estado, cliente, vehículo, recepción, cotización e historial. */
export function OrderDetailPage({ order }: { order: OrderDetail }) {
  const editable = isOrderEditable(order.status)
  const [detailsOpen, setDetailsOpen] = useState(false)

  return (
    <div className="grid gap-6">
      <div>
        <Link to="/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Órdenes
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">{formatOrderNumber(order.number)}</h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="text-muted-foreground">
            Recibido por {order.receivedBy.name} el {formatDateTime(order.createdAt)}
          </p>
        </div>
        {editable ? (
          <Button variant="outline" asChild>
            <Link to="/orders/$orderId/edit" params={{ orderId: order.id }}>
              <Pencil aria-hidden /> Editar recepción
            </Link>
          </Button>
        ) : null}
      </div>

      <Card>
        <CardContent>
          <StatusBar order={order} />
        </CardContent>
      </Card>

      {order.status === 'cancelled' ? (
        <Alert variant="destructive">
          <Ban aria-hidden />
          <AlertTitle>
            Orden cancelada
            {order.statusBeforeCancel ? ` en ${ORDER_STATUS_LABELS[order.statusBeforeCancel]}` : null}
          </AlertTitle>
          {order.cancelReason ? <AlertDescription className="whitespace-pre-line">{order.cancelReason}</AlertDescription> : null}
        </Alert>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cliente</CardTitle>
          </CardHeader>
          <CardContent>
            <Details
              rows={[
                [
                  'Nombre',
                  <Link to="/customers/$customerId" params={{ customerId: order.customer.id }} className="hover:underline">
                    {order.customer.name}
                  </Link>,
                ],
                [
                  'Teléfono',
                  <a href={`tel:${order.customer.phone}`} className="tabular-nums hover:underline">
                    {formatPhone(order.customer.phone)}
                  </a>,
                ],
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Vehículo</CardTitle>
          </CardHeader>
          <CardContent>
            <Details
              rows={[
                ['Vehículo', vehicleLabel(order.vehicle)],
                ['Placas', order.vehicle.plates && <span className="font-mono">{order.vehicle.plates}</span>],
                ['Kilometraje', <span className="tabular-nums">{formatMileage(order.mileage)}</span>],
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground">Motivo</CardTitle>
        </CardHeader>
        <CardContent>
          {order.reason ? (
            <p className="text-lg whitespace-pre-line">{order.reason}</p>
          ) : (
            <p className="text-muted-foreground">Sin motivo anotado.</p>
          )}
        </CardContent>
      </Card>

      <QuoteSection order={order} editable={isQuoteEditable(order.status)} />

      <PaymentsSection order={order} />

      <CollapsibleSection
        title="Gasolina, inventario y daños"
        summary={receptionSummary(order)}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
      >
        <div className="grid gap-6">
          <Details
            rows={[
              ['Gasolina', order.fuelLevel && FUEL_LEVEL_LABELS[order.fuelLevel]],
              ['Golpes y daños', order.damageNotes],
              ['Otros objetos', order.otherBelongings],
            ]}
          />
          <div>
            <h3 className="mb-2 text-sm font-medium">Objetos en el vehículo</h3>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3" aria-label="Objetos en el vehículo">
              {BELONGINGS.map((b) => {
                const present = order.belongings.includes(b)
                return (
                  <li key={b} className={`flex items-center gap-2 ${present ? '' : 'text-muted-foreground'}`}>
                    {present ? (
                      <Check className="size-4 text-green-600" aria-label="Sí" />
                    ) : (
                      <X className="size-4" aria-label="No" />
                    )}
                    {BELONGING_LABELS[b]}
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </CollapsibleSection>

      <OrderHistory orderId={order.id} />
    </div>
  )
}

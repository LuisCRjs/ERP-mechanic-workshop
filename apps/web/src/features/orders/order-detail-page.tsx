import {
  BELONGING_LABELS,
  BELONGINGS,
  FUEL_LEVEL_LABELS,
  formatOrderNumber,
  formatPhone,
  isOrderEditable,
  isQuoteEditable,
  isWorkEditable,
  ORDER_STATUS_LABELS,
  type OrderDetail,
  vehicleLabel,
} from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Ban, Check, FileText, Pencil, X } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { quotePdfUrl, useAddOrderNote, useSetOrderDiagnosis } from './api'
import { formatDateTime, formatMileage } from './format'
import { PaymentsSection } from '@/features/payments/payments-section'
import { OrderHistory } from './order-history'
import { PendingBar } from './pending-bar'
import { PendingParts } from './pending-parts'
import { QuoteSection } from './quote-section'
import { OrderStatusBadge } from './status-badge'
import { ItemDrafts } from './item-drafts'
import { MechanicSelect } from './mechanic-select'
import { StatusBar } from './status-bar'
import { DiagnosisForm, NotesSection } from './work-sections'
import { OrderWorkPanel } from './work-tracking'

const dash = <span className="text-muted-foreground">—</span>

function Details({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 whitespace-pre-line wrap-anywhere">{value || dash}</dd>
        </div>
      ))}
    </dl>
  )
}

function SummaryColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid min-w-0 content-start gap-3 p-6">
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  )
}

/** Gasolina, golpes y otros objetos en un grid de 3; abajo, los objetos de la lista fija. */
function ReceptionDetails({ order }: { order: OrderDetail }) {
  const fields: [string, React.ReactNode][] = [
    ['Gasolina', order.fuelLevel && FUEL_LEVEL_LABELS[order.fuelLevel]],
    ['Golpes y daños', order.damageNotes],
    ['Otros objetos', order.otherBelongings],
  ]
  return (
    <div className="grid gap-6">
      <dl className="grid gap-6 sm:grid-cols-3">
        {fields.map(([label, value]) => (
          <div key={label} className="grid min-w-0 content-start gap-1">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
            <dd className="text-sm whitespace-pre-line wrap-anywhere">{value || dash}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-2">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Objetos en el vehículo</h3>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3 lg:grid-cols-4" aria-label="Objetos en el vehículo">
          {BELONGINGS.map((b) => {
            const present = order.belongings.includes(b)
            return (
              <li key={b} className={`flex items-center gap-2 ${present ? '' : 'text-muted-foreground'}`}>
                {present ? <Check className="size-4 text-success" aria-label="Sí" /> : <X className="size-4" aria-label="No" />}
                {BELONGING_LABELS[b]}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/** Diagnóstico y avances: los escribe el mecánico y el mostrador también puede. */
function OrderWork({ order }: { order: OrderDetail }) {
  const setDiagnosis = useSetOrderDiagnosis(order.id)
  const addNote = useAddOrderNote(order.id)
  const editable = isWorkEditable(order.status)
  return (
    <div className="grid gap-6">
    <Card>
      <CardContent className="grid gap-8 md:grid-cols-2">
        <DiagnosisForm diagnosis={order.diagnosis} editable={editable} onSave={setDiagnosis.mutateAsync} />
        <NotesSection notes={order.notes} editable={editable} onAdd={addNote.mutateAsync} />
      </CardContent>
    </Card>
    <OrderWorkPanel orderId={order.id} editable={editable} />
    <PendingParts orderId={order.id} />
    </div>
  )
}

/** Detalle de la orden de servicio: estado, cliente, vehículo, recepción, cotización e historial. */
export function OrderDetailPage({ order }: { order: OrderDetail }) {
  const editable = isOrderEditable(order.status)

  return (
    <div className="grid gap-6">
      <div>
        <Link to="/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Órdenes
        </Link>
      </div>
      {/* Estado, cliente, vehículo y motivo en una sola tarjeta: lo que se ve primero al abrir la orden. */}
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-6">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="font-mono text-2xl font-semibold tracking-tight">{formatOrderNumber(order.number)}</h1>
              <OrderStatusBadge status={order.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              Recibido por {order.receivedBy.name} el {formatDateTime(order.createdAt)}
            </p>
            <MechanicSelect order={order} editable={editable} />
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" asChild>
              <a href={quotePdfUrl(order.id)} target="_blank" rel="noreferrer" aria-label="Cotización en PDF" title="Cotización en PDF">
                <FileText aria-hidden />
              </a>
            </Button>
            {editable ? (
              <Button variant="ghost" size="icon" asChild>
                <Link
                  to="/orders/$orderId/edit"
                  params={{ orderId: order.id }}
                  aria-label="Editar recepción"
                  title="Editar recepción"
                >
                  <Pencil aria-hidden />
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
        <CardContent className="py-6">
          <StatusBar order={order} />
        </CardContent>

        {order.status === 'cancelled' ? (
          <div className="px-6 pb-6">
            <Alert variant="destructive">
              <Ban aria-hidden />
              <AlertTitle>
                Orden cancelada
                {order.statusBeforeCancel ? ` en ${ORDER_STATUS_LABELS[order.statusBeforeCancel]}` : null}
              </AlertTitle>
              {order.cancelReason ? <AlertDescription className="whitespace-pre-line">{order.cancelReason}</AlertDescription> : null}
            </Alert>
          </div>
        ) : null}

        <div className="grid border-t md:grid-cols-3 md:divide-x max-md:divide-y">
          <SummaryColumn title="Cliente">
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
                  order.customer.phone ? (
                    <a href={`tel:${order.customer.phone}`} className="tabular-nums hover:underline">
                      {formatPhone(order.customer.phone)}
                    </a>
                  ) : null,
                ],
              ]}
            />
          </SummaryColumn>
          <SummaryColumn title="Vehículo">
            <Details
              rows={[
                ['Vehículo', vehicleLabel(order.vehicle)],
                ['Placas', order.vehicle.plates && <span className="font-mono">{order.vehicle.plates}</span>],
                ['No. económico', order.vehicle.unitNumber && <span className="font-mono">{order.vehicle.unitNumber}</span>],
                ['VIN', order.vehicle.vin && <span className="font-mono">{order.vehicle.vin}</span>],
                ['Kilometraje', <span className="tabular-nums">{formatMileage(order.mileage)}</span>],
              ]}
            />
          </SummaryColumn>
          <SummaryColumn title="Motivo">
            {order.reason ? (
              <p className="whitespace-pre-line wrap-anywhere">{order.reason}</p>
            ) : (
              <p className="text-sm text-muted-foreground">Sin motivo anotado.</p>
            )}
          </SummaryColumn>
        </div>
      </Card>

      {/* Secciones de la orden en pestañas: se ve una a la vez para no alargar la pantalla. */}
      <Tabs defaultValue="quote">
        <TabsList aria-label="Secciones de la orden">
          <TabsTrigger value="quote">Cotización</TabsTrigger>
          <TabsTrigger value="work">Trabajo</TabsTrigger>
          <TabsTrigger value="payments">Cobros</TabsTrigger>
          <TabsTrigger value="reception">Gasolina e inventario</TabsTrigger>
          <TabsTrigger value="history">Historial</TabsTrigger>
        </TabsList>
        <TabsContent value="quote" className="grid gap-4">
          <PendingBar order={order} />
          {isQuoteEditable(order.status) ? <ItemDrafts order={order} /> : null}
          <QuoteSection order={order} editable={isQuoteEditable(order.status)} />
        </TabsContent>
        <TabsContent value="work">
          <OrderWork order={order} />
        </TabsContent>
        <TabsContent value="payments">
          <PaymentsSection order={order} />
        </TabsContent>
        <TabsContent value="reception">
          <Card>
            <CardContent>
              <ReceptionDetails order={order} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <Card>
            <CardContent>
              <OrderHistory orderId={order.id} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

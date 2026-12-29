import {
  formatMoney,
  formatOrderNumber,
  formatPhone,
  isOrderEditable,
  ORDER_STATUS_LABELS,
  type OrderDetail,
  statusChangeLabel,
  statusChanges,
  vehicleLabel,
} from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { Ban, ChevronDown, Ellipsis, FileText, HandCoins, Pencil, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useCurrentUser } from '@/features/auth/session'
import { invoicePdfUrl } from '@/features/invoices/api'
import { orderPdfUrl, quotePdfUrl } from './api'
import { formatDateTime, formatMileage } from './format'
import { MechanicSelect } from './mechanic-select'
import { NextStep } from './next-step'
import { useOrderActions } from './order-actions'
import { orderMoney } from './order-money'
import { OrderStatusBadge } from './status-badge'
import { StatusBar } from './status-bar'

/** Lo primero que se ve de la orden: en qué va, qué sigue, qué vehículo es, de quién y cuánto se debe. */
export function OrderHeader({ order }: { order: OrderDetail }) {
  const { role } = useCurrentUser()
  const editable = isOrderEditable(order.status)
  const { changeStatus, collect, collectAndDeliver, dialogs } = useOrderActions(order)
  const closing = statusChanges(order, role).find((c) => c.kind === 'cancel' || c.kind === 'reopen')

  return (
    <Card className="gap-0 py-0">
      <div className="flex items-start justify-between gap-4 px-4 pt-5 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">{formatOrderNumber(order.number)}</h1>
            <OrderStatusBadge status={order.status} quoteSentAt={order.quoteSentAt} />
          </div>
          <p className="text-sm text-muted-foreground">
            Recibido por {order.receivedBy.name} el {formatDateTime(order.createdAt)}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="max-sm:hidden">
                <FileText aria-hidden /> Ver PDF <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <PdfItems order={order} />
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="max-sm:size-11" aria-label="Más acciones">
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <PdfItems order={order} className="sm:hidden" />
              {editable ? (
                <DropdownMenuItem className="max-sm:py-3" asChild>
                  <Link to="/orders/$orderId/edit" params={{ orderId: order.id }}>
                    <Pencil aria-hidden /> Editar recepción
                  </Link>
                </DropdownMenuItem>
              ) : null}
              {closing ? (
                <DropdownMenuItem
                  className="max-sm:py-3"
                  variant={closing.kind === 'cancel' ? 'destructive' : 'default'}
                  onSelect={() => changeStatus(closing)}
                >
                  {closing.kind === 'cancel' ? <Ban aria-hidden /> : <RotateCcw aria-hidden />} {statusChangeLabel(closing)}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid gap-4 px-4 pt-3 pb-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8">
        <StatusBar order={order} onChange={changeStatus} />
        <NextStep order={order} onChange={changeStatus} onCollectAndDeliver={collectAndDeliver} />
      </div>

      {order.status === 'cancelled' ? (
        <div className="px-4 pb-5 sm:px-6">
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

      {/* Las líneas entre secciones son el fondo que se ve por el espacio de 1 px. */}
      <div className="grid gap-px overflow-hidden rounded-b-xl border-t bg-border sm:grid-cols-2 lg:grid-cols-[1.25fr_1.1fr_1fr]">
        <VehicleSummary order={order} />
        <HeaderSection title="Cliente">
          <Link
            to="/customers/$customerId"
            params={{ customerId: order.customer.id }}
            className="font-semibold wrap-anywhere hover:underline touch:flex touch:min-h-11 touch:items-center"
          >
            {order.customer.name}
          </Link>
          {order.customer.phone ? (
            <a href={`tel:${order.customer.phone}`} className="justify-self-start text-sm tabular-nums hover:underline touch:flex touch:min-h-11 touch:items-center">
              {formatPhone(order.customer.phone)}
            </a>
          ) : null}
          <div className="mt-2">
            <MechanicSelect order={order} editable={editable} />
          </div>
        </HeaderSection>
        <MoneySummary order={order} onCollect={collect} />
      </div>

      {dialogs}
    </Card>
  )
}

/** Los documentos para el cliente; la factura, cuando ya existe. */
function PdfItems({ order, className = '' }: { order: OrderDetail; className?: string }) {
  const documents = [
    { label: 'Cotización', url: quotePdfUrl(order.id) },
    { label: 'Orden de servicio', url: orderPdfUrl(order.id) },
  ]
  if (order.invoice && order.invoice.status !== 'pending') documents.push({ label: 'Factura', url: invoicePdfUrl(order.invoice.id) })
  return documents.map((d) => (
    <DropdownMenuItem key={d.label} className={`max-sm:py-3 ${className}`} asChild>
      <a href={d.url} target="_blank" rel="noreferrer">
        <FileText aria-hidden /> {d.label}
      </a>
    </DropdownMenuItem>
  ))
}

function HeaderSection({ title, className = '', children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`grid min-w-0 content-start gap-1 bg-card px-4 py-4 sm:px-6 ${className}`}>
      <h2 className="text-sm text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

/** El vehículo con sus datos etiquetados; lo que no se capturó no ocupa lugar. */
function VehicleSummary({ order }: { order: OrderDetail }) {
  const { vehicle } = order
  const rows: [string, string, boolean][] = [
    ['Placas', vehicle.plates ?? 'Sin placas', !!vehicle.plates],
    ['Kilometraje', formatMileage(order.mileage), false],
  ]
  if (vehicle.unitNumber) rows.push(['No. económico', vehicle.unitNumber, true])
  if (vehicle.vin) rows.push(['VIN', vehicle.vin, true])
  return (
    <HeaderSection title="Vehículo">
      <p className="font-semibold wrap-anywhere">{vehicleLabel(vehicle)}</p>
      <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value, mono]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={`wrap-anywhere tabular-nums ${mono ? 'font-mono' : ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </HeaderSection>
  )
}

function MoneySummary({ order, onCollect }: { order: OrderDetail; onCollect: () => void }) {
  const { kind, label, amount, tone, collected } = orderMoney(order)
  const cancelled = order.status === 'cancelled'
  const collectedText = collected ? `cobrado ${formatMoney(collected)}` : null

  let detail: string | null = null
  if (cancelled) detail = kind === 'credit' ? 'Registra la devolución en Cobros.' : 'Cancelada, no se cobra.'
  else if (kind === 'owed' || kind === 'credit') detail = [`Total ${formatMoney(order.total)}`, collectedText].filter(Boolean).join(', ')
  else if (collected && kind !== 'paid') detail = `Anticipo de ${formatMoney(collected)}`

  // Terminada, cobrar ya es el siguiente paso.
  const canCollect = kind === 'owed' && order.status !== 'finished'
  return (
    <HeaderSection title={kind === 'quoted' && !cancelled ? `${label}, sin autorizar` : label} className="max-sm:order-first sm:max-lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={`text-xl font-semibold tabular-nums ${tone}`}>{formatMoney(amount)}</p>
          {detail ? <p className="text-sm text-muted-foreground tabular-nums">{detail}</p> : null}
        </div>
        {canCollect ? (
          <Button variant="outline" className="max-sm:h-11" onClick={onCollect}>
            <HandCoins aria-hidden /> Cobrar
          </Button>
        ) : null}
      </div>
    </HeaderSection>
  )
}

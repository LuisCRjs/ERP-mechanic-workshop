import {
  formatMoney,
  formatOrderNumber,
  formatPhone,
  fromHundredths,
  isOrderEditable,
  ORDER_FLOW,
  ORDER_STATUS_LABELS,
  type OrderDetail,
  type StatusChange,
  statusChangeLabel,
  statusChanges,
  toHundredths,
  vehicleLabel,
} from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { Ban, Ellipsis, FileText, HandCoins, Pencil, RotateCcw } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useCurrentUser } from '@/features/auth/session'
import { CollectDialog } from '@/features/payments/collect-dialog'
import { quotePdfUrl } from './api'
import { formatDateTime, formatMileage } from './format'
import { MechanicSelect } from './mechanic-select'
import { NextStep } from './next-step'
import { OrderStatusBadge } from './status-badge'
import { StatusBar } from './status-bar'
import { StatusDialog } from './status-dialog'

/** Lo primero que se ve de la orden: en qué va, qué sigue, qué vehículo es, de quién y cuánto se debe. */
export function OrderHeader({ order }: { order: OrderDetail }) {
  const { role } = useCurrentUser()
  const editable = isOrderEditable(order.status)
  const [change, setChange] = useState<StatusChange | null>(null)
  const [collecting, setCollecting] = useState(false)
  // "Cobrar y entregar": al quedar pagada se abre la confirmación de entrega.
  const [delivering, setDelivering] = useState<'collecting' | 'paid' | null>(null)

  const changes = statusChanges(order, role)
  const closing = changes.find((c) => c.kind === 'cancel' || c.kind === 'reopen')
  const deliver = changes.find((c) => c.to === 'delivered' && c.kind === 'forward')
  const paid = toHundredths(order.balance) <= 0

  // El saldo de la orden se vuelve a consultar después del cobro: se espera a que llegue.
  useEffect(() => {
    if (delivering !== 'paid' || !paid) return
    setDelivering(null)
    if (deliver) setChange(deliver)
  }, [delivering, paid, deliver])

  function collectAndDeliver() {
    setChange(null)
    setDelivering('collecting')
    setCollecting(true)
  }

  return (
    <Card className="gap-0 py-0">
      <div className="flex items-start justify-between gap-4 px-4 pt-5 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">{formatOrderNumber(order.number)}</h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            Recibido por {order.receivedBy.name} el {formatDateTime(order.createdAt)}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" className="max-sm:hidden" asChild>
            <a href={quotePdfUrl(order.id)} target="_blank" rel="noreferrer">
              <FileText aria-hidden /> Ver PDF
            </a>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="max-sm:size-11" aria-label="Más acciones">
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="max-sm:py-3 sm:hidden" asChild>
                <a href={quotePdfUrl(order.id)} target="_blank" rel="noreferrer">
                  <FileText aria-hidden /> Ver PDF
                </a>
              </DropdownMenuItem>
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
                  onSelect={() => setChange(closing)}
                >
                  {closing.kind === 'cancel' ? <Ban aria-hidden /> : <RotateCcw aria-hidden />} {statusChangeLabel(closing)}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid gap-4 px-4 pt-3 pb-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8">
        <StatusBar order={order} onChange={setChange} />
        <NextStep order={order} onChange={setChange} onCollectAndDeliver={collectAndDeliver} />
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
            className="font-semibold wrap-anywhere hover:underline"
          >
            {order.customer.name}
          </Link>
          {order.customer.phone ? (
            <a href={`tel:${order.customer.phone}`} className="justify-self-start text-sm tabular-nums hover:underline">
              {formatPhone(order.customer.phone)}
            </a>
          ) : null}
          <MechanicSelect order={order} editable={editable} />
        </HeaderSection>
        <MoneySummary order={order} onCollect={() => setCollecting(true)} />
      </div>

      <StatusDialog order={order} change={change} onClose={() => setChange(null)} onCollect={collectAndDeliver} />
      <CollectDialog
        order={order}
        summary={order}
        kind={collecting ? 'payment' : null}
        onCollected={(balance) => setDelivering((d) => (d && toHundredths(balance) <= 0 ? 'paid' : null))}
        onClose={() => {
          setCollecting(false)
          setDelivering((d) => (d === 'collecting' ? null : d))
        }}
      />
    </Card>
  )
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

/** El cliente ya autorizó: antes de eso el total es una cotización, no una deuda. */
const isAuthorized = (order: OrderDetail) =>
  ORDER_FLOW.indexOf(order.status as (typeof ORDER_FLOW)[number]) >= ORDER_FLOW.indexOf('approved')

function MoneySummary({ order, onCollect }: { order: OrderDetail; onCollect: () => void }) {
  const total = toHundredths(order.total)
  const balance = toHundredths(order.balance)
  const cancelled = order.status === 'cancelled'
  const collected = (cancelled ? 0 : total) - balance
  const collectedText = collected > 0 ? `cobrado ${formatMoney(fromHundredths(collected))}` : null

  let title = 'Pagada'
  let amount = order.total
  let tone = 'text-success'
  let detail: string | null = null
  if (balance < 0 && (cancelled || isAuthorized(order))) {
    title = cancelled ? 'Falta devolver al cliente' : 'A favor del cliente'
    amount = fromHundredths(-balance)
    tone = 'text-destructive'
    detail = cancelled ? 'Registra la devolución en Cobros.' : `Total ${formatMoney(order.total)}, ${collectedText}`
  } else if (cancelled) {
    title = 'Cotizado'
    tone = 'text-muted-foreground'
    detail = 'Cancelada, no se cobra.'
  } else if (!isAuthorized(order)) {
    title = total ? 'Cotizado, sin autorizar' : 'Sin cotizar'
    tone = total ? '' : 'text-muted-foreground'
    detail = collected > 0 ? `Anticipo de ${formatMoney(fromHundredths(collected))}` : null
  } else if (balance > 0) {
    title = 'Debe'
    amount = order.balance
    tone = 'text-destructive'
    detail = [`Total ${formatMoney(order.total)}`, collectedText].filter(Boolean).join(', ')
  } else if (!total) {
    title = 'Total'
    tone = ''
  }

  // Terminada, cobrar ya es el siguiente paso.
  const canCollect = title === 'Debe' && order.status !== 'finished'
  return (
    <HeaderSection title={title} className="max-sm:order-first sm:max-lg:col-span-2">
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

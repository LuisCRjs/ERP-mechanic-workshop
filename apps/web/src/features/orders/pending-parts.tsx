import {
  formatCost,
  formatOrderNumber,
  formatQuantity,
  PART_ORDER_METHOD_LABELS,
  type PartRequest,
  type PartRequestAction,
  partRequestList,
  type PartToOrder,
  vehicleLabel,
  can,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { formatPromised, waitingText } from './format'
import { OrderPartsDialog } from './order-parts-dialog'
import { pendingPartsQueryOptions, usePartAction, usePartPrice } from './parts-api'
import { TakeButton } from './take-button'

/**
 * Piezas de las órdenes aprobadas que esperan algo del mostrador. Solo se
 * muestran las listas con algo pendiente. Con `orderId`, las de esa orden.
 */
export function PendingParts({ orderId }: { orderId?: string }) {
  const { data, isError } = useQuery(pendingPartsQueryOptions)
  const [selected, setSelected] = useState<string[]>([])
  const [ordering, setOrdering] = useState<PartToOrder[] | null>(null)
  if (isError) return <p className="text-destructive">No se pudieron cargar las piezas pendientes.</p>
  if (!data) return null

  const mine = <T extends { order: { id: string } }>(rows: T[]) => (orderId ? rows.filter((r) => r.order.id === orderId) : rows)
  const toOrder = mine(data.toOrder)
  const requests = mine(data.requests)
  const inList = (list: ReturnType<typeof partRequestList>) => requests.filter((r) => partRequestList(r) === list)
  // Primero las atrasadas y luego por la fecha prometida; sin fecha, al final.
  const toArrive = inList('to_arrive').sort((a, b) => (a.promisedOn ?? '9999').localeCompare(b.promisedOn ?? '9999'))
  const toCapture = inList('to_capture')
  const toReturn = inList('to_return')
  const pricier = requests.filter((r) => r.priceReview === 'pending')
  const chosen = toOrder.filter((r) => selected.includes(r.itemId))

  return (
    <>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <PartList title="Piezas por pedir" count={toOrder.length}>
          {toOrder.map((r) => (
            <PartRow
              key={r.itemId}
              row={r}
              showOrder={!orderId}
              detail={r.supplier ? `Proveedor propuesto: ${r.supplier.name}` : 'Sin proveedor conocido'}
              select={
                <input
                  type="checkbox"
                  className="mt-1"
                  aria-label={`Elegir ${r.description}`}
                  checked={selected.includes(r.itemId)}
                  onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.itemId] : s.filter((x) => x !== r.itemId)))}
                />
              }
            >
              <Button size="sm" onClick={() => setOrdering([r])}>
                Pedir
              </Button>
              <TakeButton order={r.order} />
            </PartRow>
          ))}
          {chosen.length > 1 ? (
            <li className="p-4">
              <Button className="w-full" onClick={() => setOrdering(chosen)}>
                Pedir las {chosen.length} elegidas juntas
              </Button>
            </li>
          ) : null}
        </PartList>

        <PartList title="Piezas por llegar" count={toArrive.length}>
          {toArrive.map((r) => (
            <PartRow
              key={r.id}
              row={r}
              showOrder={!orderId}
              detail={
                <>
                  {r.method ? `${PART_ORDER_METHOD_LABELS[r.method]}, ` : ''}
                  {r.supplier?.name}
                  {'. '}
                  {r.promisedOn ? (
                    <span className={r.overdue ? 'font-medium text-destructive' : undefined}>
                      {r.overdue ? 'Atrasada, era para el ' : 'Llega el '}
                      {formatPromised(r.promisedOn)}
                    </span>
                  ) : (
                    'Sin fecha'
                  )}
                </>
              }
            >
              <ActionButton request={r} action="arrived" variant="default">
                Ya llegó
              </ActionButton>
              <ActionButton request={r} action="cancel">
                No la surtieron
              </ActionButton>
            </PartRow>
          ))}
        </PartList>

        <PartList title="Facturas por capturar" count={toCapture.length}>
          {toCapture.map((r) => (
            <PartRow key={r.id} row={r} showOrder={!orderId} detail={`Llegó de ${r.supplier?.name ?? 'proveedor'}`}>
              <Button size="sm" asChild>
                <Link to="/receipts/new">Registrar entrada</Link>
              </Button>
              <ActionButton request={r} action="captured">
                Ya está capturada
              </ActionButton>
              {r.status === 'arrived' && r.order.status !== 'finished' && r.order.status !== 'delivered' ? (
                <ActionButton request={r} action="not_arrived">
                  No ha llegado
                </ActionButton>
              ) : null}
            </PartRow>
          ))}
        </PartList>

        <PartList title="No le quedaron al vehículo" count={toReturn.length}>
          {toReturn.map((r) => (
            <PartRow
              key={r.id}
              row={r}
              showOrder={!orderId}
              detail={
                <>
                  <span className="text-foreground">{r.note}</span>
                  <br />
                  {r.supplier ? `De ${r.supplier.name}. ` : 'Salió del almacén. '}
                  {r.captured && r.supplier ? 'Su factura ya está registrada: si la devuelves, registra también la nota de crédito.' : null}
                </>
              }
            >
              <ActionButton request={r} action="returned" variant="default">
                Se devolvió
              </ActionButton>
              <ActionButton request={r} action="kept">
                Se queda en almacén
              </ActionButton>
            </PartRow>
          ))}
        </PartList>

        <PartList title="Costaron más que lo cotizado" count={pricier.length}>
          {pricier.map((r) => (
            <PartRow
              key={r.id}
              row={r}
              showOrder={!orderId}
              detail={
                r.unitCost && r.quotedCost
                  ? `Se cotizó con costo de ${formatCost(r.quotedCost)} y costó ${formatCost(r.unitCost)}, sin IVA`
                  : null
              }
            >
              <PriceDecision request={r} />
            </PartRow>
          ))}
        </PartList>
      </div>
      {ordering ? (
        <OrderPartsDialog
          rows={ordering}
          onClose={(ordered) => {
            setOrdering(null)
            if (ordered) setSelected([])
          }}
        />
      ) : null}
    </>
  )
}

function PartList({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null
  return (
    <section aria-label={title} className="grid gap-3">
      <h2 className="font-semibold">
        {title} <span className="font-normal text-muted-foreground">({count})</span>
      </h2>
      <ul className="grid divide-y rounded-lg border bg-background">{children}</ul>
    </section>
  )
}

function PartRow({
  row,
  detail,
  select,
  showOrder,
  children,
}: {
  row: PartToOrder | PartRequest
  detail: ReactNode
  select?: ReactNode
  showOrder: boolean
  children: ReactNode
}) {
  const number = [row.part.brandName, row.part.partNumber].filter(Boolean).join(' ')
  return (
    <li className="flex gap-3 p-4">
      {select}
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 wrap-anywhere">
            <span className="font-medium">{row.description}</span>{' '}
            <span className="text-muted-foreground tabular-nums">× {formatQuantity(row.quantity)}</span>
          </p>
          <span className="shrink-0 text-sm tabular-nums" title="Tiempo esperando">
            {waitingText(row.since)}
          </span>
        </div>
        <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
          {number ? <span className="font-mono">{number}</span> : null}
          {showOrder ? (
            <Link to="/orders/$orderId" params={{ orderId: row.order.id }} className="hover:underline">
              <span className="font-mono">{formatOrderNumber(row.order.number)}</span> {vehicleLabel(row.order.vehicle)}
            </Link>
          ) : null}
          {row.order.status === 'cancelled' ? <span className="text-destructive">Orden cancelada</span> : null}
        </p>
        {detail ? <p className="text-sm text-muted-foreground">{detail}</p> : null}
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </li>
  )
}

function ActionButton({
  request,
  action,
  variant = 'outline',
  children,
}: {
  request: PartRequest
  action: PartRequestAction
  variant?: 'default' | 'outline'
  children: ReactNode
}) {
  const mutation = usePartAction()
  return (
    <Button
      size="sm"
      variant={variant}
      disabled={mutation.isPending}
      onClick={() => mutation.mutate({ id: request.id, action }, { onError: (err) => toast.error(readApiError(err).message) })}
    >
      {children}
    </Button>
  )
}

function PriceDecision({ request }: { request: PartRequest }) {
  const me = useCurrentUser()
  const mutation = usePartPrice()
  if (!can(me.role, 'orders.decidePrice')) return <p className="text-sm">Decide el Administrador.</p>
  const decide = (decision: 'keep' | 'reauthorize') =>
    mutation.mutate({ id: request.id, decision }, { onError: (err) => toast.error(readApiError(err).message) })
  const canReauthorize = ['quote', 'approved', 'in_progress'].includes(request.order.status)
  return (
    <>
      <Button size="sm" disabled={mutation.isPending} onClick={() => decide('keep')}>
        Respetar el precio
      </Button>
      {canReauthorize ? (
        <Button
          size="sm"
          variant="outline"
          title="La orden regresa a Cotización para cambiar el precio y volver a preguntarle al cliente"
          disabled={mutation.isPending}
          onClick={() => decide('reauthorize')}
        >
          Volver a cotizar
        </Button>
      ) : null}
    </>
  )
}

import {
  ORDER_FLOW,
  ORDER_STATUS_LABELS,
  type OrderDetail,
  type OrderStatus,
  type StatusChange,
  statusChangeLabel,
  statusChanges,
} from '@erp/shared'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useCurrentUser } from '@/features/auth/session'
import { cn } from '@/lib/utils'

const STEPS = ORDER_FLOW.length
/** Centro de la estación `i`, en % del ancho del camino (las estaciones tienen el mismo ancho). */
const stationCenter = (i: number) => ((i + 0.5) / STEPS) * 100
const flowIndex = (s: OrderStatus) => ORDER_FLOW.indexOf(s as (typeof ORDER_FLOW)[number])

/** Duración del viaje del carrito según cuántas estaciones recorre. */
const tripDuration = (stations: number) => Math.min(500 + stations * 350, 2400)
/** Espera a que se cierre el diálogo antes de arrancar, para que el viaje se vea completo. */
const START_DELAY = 200

/** En la estación, reabrir dice a dónde vuelve (el botón aparte solo dice "Reabrir orden"). */
const stationLabel = (c: StatusChange) =>
  c.kind === 'reopen' ? `Reabrir orden en ${ORDER_STATUS_LABELS[c.to]}` : statusChangeLabel(c)

type Trip = { index: number; direction: 'forward' | 'back' | null; duration: number }

/**
 * Barra de estados de la orden: cada estación del camino (recepción → … → entregada)
 * es un botón si se puede pasar a ella; al confirmar, el carrito avanza hasta la
 * nueva estación, o se echa de reversa si se regresa. Si no cabe (celular), se
 * recorre sola para dejar a la vista la estación actual.
 */
export function StatusBar({ order, onChange }: { order: OrderDetail; onChange: (change: StatusChange) => void }) {
  const { role } = useCurrentUser()
  const changes = statusChanges(order, role)
  const cancelled = order.status === 'cancelled'
  const index = flowIndex(cancelled ? (order.statusBeforeCancel ?? 'reception') : order.status)

  // El carrito se dibuja en `trip.index`; cuando cambia el estado, viaja de donde estaba al nuevo.
  const [trip, setTrip] = useState<Trip>({ index, direction: null, duration: 0 })
  const from = useRef(index)
  useEffect(() => {
    if (index === from.current) return
    const direction = index > from.current ? 'forward' : 'back'
    const duration = tripDuration(Math.abs(index - from.current))
    from.current = index
    setTrip({ index, direction, duration })
    const arrived = setTimeout(() => setTrip((t) => ({ ...t, direction: null })), duration + START_DELAY)
    return () => clearTimeout(arrived)
  }, [index])

  // En celular no caben las siete: la actual queda al centro.
  const track = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = track.current
    if (box) box.scrollLeft = (stationCenter(index) / 100) * box.scrollWidth - box.clientWidth / 2
  }, [index])

  const changeTo = (step: OrderStatus) =>
    changes.find((c) => c.to === step && (c.kind === 'forward' || c.kind === 'back' || c.kind === 'reopen'))

  return (
    <div ref={track} className="min-w-0 overflow-x-auto pb-1 max-sm:[scrollbar-width:none]">
      <div className={cn('relative min-w-[640px]', cancelled && 'grayscale opacity-60')}>
        {/* Camino: gris de la primera a la última estación; recorrido, en color. */}
        <div
          aria-hidden
          className="absolute top-[42px] h-1.5 rounded-full bg-muted"
          style={{ left: `${stationCenter(0)}%`, right: `${100 - stationCenter(STEPS - 1)}%` }}
        />
        <div
          aria-hidden
          className="absolute top-[42px] h-1.5 rounded-full bg-primary transition-[width] ease-in-out motion-reduce:transition-none"
          style={{
            left: `${stationCenter(0)}%`,
            width: `${stationCenter(trip.index) - stationCenter(0)}%`,
            transitionDuration: `${trip.duration}ms`,
            transitionDelay: `${START_DELAY}ms`,
          }}
        />

        <div
          aria-hidden
          data-testid="order-car"
          data-moving={trip.direction ?? undefined}
          className="absolute top-[17px] -translate-x-1/2 transition-[left] ease-in-out motion-reduce:transition-none"
          style={{
            left: `${stationCenter(trip.index)}%`,
            transitionDuration: `${trip.duration}ms`,
            transitionDelay: `${START_DELAY}ms`,
          }}
        >
          <CarIcon />
        </div>

        <ol aria-label="Estado de la orden" className="relative grid grid-cols-7 pt-[37px]">
          {ORDER_FLOW.map((step, i) => {
            const change = changeTo(step)
            const isCurrent = i === index && !cancelled
            const done = i < index || (i === index && step === 'delivered')
            const content = (
              <>
                <span
                  className={cn(
                    'flex size-4 items-center justify-center rounded-full border-2 bg-background transition-colors',
                    (done || isCurrent) && 'border-primary',
                    done && 'bg-primary text-primary-foreground',
                    isCurrent && 'ring-4 ring-primary/15',
                    !done && !isCurrent && 'border-muted-foreground/40',
                    change && 'group-hover:border-primary group-hover:ring-4 group-hover:ring-primary/10',
                  )}
                >
                  {done ? <Check className="size-2.5" strokeWidth={4} aria-hidden /> : null}
                </span>
                <span
                  className={cn(
                    'text-xs',
                    isCurrent ? 'font-semibold' : 'text-muted-foreground',
                    change && 'group-hover:text-foreground',
                  )}
                >
                  {ORDER_STATUS_LABELS[step]}
                </span>
              </>
            )
            return (
              <li key={step} aria-current={isCurrent ? 'step' : undefined} className="flex justify-center">
                {change ? (
                  <button
                    type="button"
                    onClick={() => onChange(change)}
                    title={stationLabel(change)}
                    aria-label={stationLabel(change)}
                    className="group flex cursor-pointer flex-col items-center gap-1.5 rounded-md px-2 pt-[3px] pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 px-2 pt-[3px] pb-1">{content}</div>
                )}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}

/** Carrito visto de lado, mirando a la derecha (hacia adelante en el camino). */
function CarIcon() {
  const wheel = (cx: number) => (
    <g className="car-wheel">
      <circle cx={cx} cy={21} r={4.5} className="fill-foreground" />
      <circle cx={cx} cy={21} r={1.8} className="fill-muted" />
      <path d={`M${cx} 17v8M${cx - 4} 21h8`} className="stroke-muted" strokeWidth={0.9} />
    </g>
  )
  return (
    <svg width={52} height={27} viewBox="0 0 52 27" className="block overflow-visible drop-shadow-sm">
      <g className="car-body">
        <path
          d="M5 19v-5.5Q5 11 7.5 11H15l5.5-6.2Q21.6 3.5 23.5 3.5h11q1.9 0 3 1.3L43 11l3.6.8Q49 12.4 49 15v4q0 2-2 2H7q-2 0-2-2Z"
          className="fill-primary"
        />
        <path d="M17.6 11l4.4-5h6.8v5Z" className="fill-background/85" />
        <path d="M31 11V6h4.3q1 0 1.6.7L40.6 11Z" className="fill-background/85" />
        <rect x={46} y={13.5} width={3} height={2.2} rx={0.8} className="fill-amber-300" />
        <rect x={5} y={13.5} width={2.2} height={2.2} rx={0.6} className="fill-red-500" />
        {/* Luz de reversa: parpadea solo cuando se echa para atrás. */}
        <circle cx={4} cy={17} r={3} className="car-reverse-light fill-white" style={{ filter: 'blur(0.6px)' }} />
      </g>
      {wheel(14)}
      {wheel(39)}
    </svg>
  )
}

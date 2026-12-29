import {
  can,
  formatMoney,
  formatOrderNumber,
  formatPhone,
  formatQuantity,
  type Role,
  type Vehicle,
  vehicleLabel,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link, type LinkProps } from '@tanstack/react-router'
import { Car, CarFront, ClipboardList, type LucideIcon, Package, Search, Users, X } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useSidebar } from '@/components/app-shell/sidebar-store'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { OrderStatusBadge } from '@/features/orders/status-badge'
import { cn } from '@/lib/utils'
import { isSearchable, type SearchResults, useSearchOptions } from './api'

/** Resultados a la vista de cada grupo; para los demás está "Ver todos". */
const PER_GROUP = 5

type Option = { key: string; link: LinkProps; icon: LucideIcon; title: ReactNode; detail?: ReactNode; side?: ReactNode }
type Group = { label: string; options: Option[] }

/** Buscador general del mostrador: se abre desde el menú, el encabezado o con Ctrl K. */
export function SearchDialog({ role }: { role: Role }) {
  const { searchOpen, setSearchOpen } = useSidebar()
  // Quién lo abrió, para regresarle el foco al cerrar.
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      // Con otra ventana abierta (un cobro a medias) no se encima.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return
      setSearchOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setSearchOpen])

  return (
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="top-[12vh] max-h-[70vh] translate-y-0 grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 sm:max-w-xl"
        onOpenAutoFocus={() => {
          opener.current = document.activeElement as HTMLElement | null
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          opener.current?.focus()
        }}
      >
        <DialogTitle className="sr-only">Buscar</DialogTitle>
        <SearchPanel role={role} onClose={() => setSearchOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

export function SearchPanel({ role, onClose }: { role: Role; onClose: () => void }) {
  const id = useId()
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const typed = text.trim()
  useEffect(() => {
    const t = setTimeout(() => setQ(typed), 250)
    return () => clearTimeout(t)
  }, [typed])

  const { data, isError, isPlaceholderData, isFetching, refetch } = useQuery(useSearchOptions(q))
  const searching = isSearchable(typed)
  // Mientras llega lo nuevo, lo anterior se ve apagado y no se puede abrir.
  const waiting = searching && (typed !== q || isPlaceholderData || (isFetching && !data))
  const failed = searching && !waiting && isError
  const groups = searching ? (data && !failed ? resultGroups(data, q, role) : []) : START
  const missing = data ? missingLists(data) : []
  const options = groups.flatMap((g) => g.options)
  const current = waiting ? -1 : Math.min(active, options.length - 1)
  const optionId = (i: number) => `${id}-${i}`

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (current < 0) return
      const next = (current + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      setActive(next)
      document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' })
    }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      // Todavía no llega lo que escribió: se busca ya, sin abrir algo de antes.
      if (current < 0) setQ(typed)
      else document.getElementById(optionId(current))?.click()
    }
  }

  let index = -1
  return (
    <>
      <div className="flex h-14 items-center gap-2 border-b pr-1.5 pl-4">
        <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        {/* Sin autoFocus: el diálogo ya enfoca lo primero, después de anotar quién lo abrió. */}
        <input
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={current >= 0 ? optionId(current) : undefined}
          aria-label="Buscar"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={100}
          placeholder="Placas, folio, cliente o refacción"
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        <DialogClose
          aria-label="Cerrar"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <X className="size-5" aria-hidden />
        </DialogClose>
      </div>
      <div className="min-h-0 overflow-y-auto" aria-busy={waiting}>
        <p role="status" className={cn('px-5 py-4 text-sm text-muted-foreground', (options.length > 0 || failed) && 'sr-only')}>
          {waiting
            ? 'Buscando…'
            : failed
              ? null
              : options.length === 0
                ? `No encontramos “${typed}”.`
                : searching
                  ? options.length === 1
                    ? '1 resultado'
                    : `${options.length} resultados`
                  : null}
        </p>
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 px-5 pb-4 text-sm">
            <span className="text-destructive">No se pudo buscar.</span>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Intentar de nuevo
            </Button>
          </div>
        ) : null}
        <div id={`${id}-list`} role="listbox" aria-label="Resultados" className={cn(waiting && 'pointer-events-none opacity-50')}>
          {groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} className="p-2 not-first:border-t">
              <div className="px-3 py-1.5 text-sm text-muted-foreground" aria-hidden>
                {g.label}
              </div>
              {g.options.map((o) => {
                index += 1
                const i = index
                const Icon = o.icon
                return (
                  <Link
                    key={o.key}
                    {...o.link}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === current}
                    tabIndex={-1}
                    onClick={onClose}
                    onMouseMove={() => i !== active && setActive(i)}
                    className="flex min-h-11 items-center gap-3 rounded-md px-3 py-2 aria-selected:bg-muted"
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="grid min-w-0 flex-1">
                      <span className="font-medium wrap-anywhere">{o.title}</span>
                      {o.detail ? <span className="truncate text-sm text-muted-foreground">{o.detail}</span> : null}
                    </span>
                    {o.side ? <span className="shrink-0 text-right text-sm tabular-nums">{o.side}</span> : null}
                  </Link>
                )
              })}
            </div>
          ))}
        </div>
        {searching && !waiting && !failed && missing.length ? (
          <p className="border-t px-5 py-3 text-sm text-destructive">No se pudo buscar en {missing.join(' ni en ')}.</p>
        ) : null}
      </div>
    </>
  )
}

/** Antes de escribir. */
const START: Group[] = [
  {
    label: 'También puedes',
    options: [
      {
        key: 'lookup',
        link: { to: '/lookup' },
        icon: CarFront,
        title: 'Ver refacciones por vehículo',
        detail: 'Por placas o por marca, modelo y año',
      },
    ],
  },
]

const missingLists = (r: SearchResults) =>
  [
    r.orders ? null : 'órdenes',
    r.vehicles ? null : 'vehículos',
    r.customers ? null : 'clientes',
    r.parts ? null : 'refacciones',
  ].filter((x) => x !== null)

/** Con qué se encuentra este vehículo en su lista. */
const vehicleQuery = (v: Vehicle) => v.plates ?? v.vin ?? v.unitNumber ?? vehicleLabel(v)

function resultGroups({ orders, vehicles, customers, parts }: SearchResults, q: string, role: Role): Group[] {
  const all = (total: number, label: string, link: LinkProps, icon: LucideIcon): Option[] =>
    total > PER_GROUP ? [{ key: 'all', link, icon, title: `Ver ${label} (${total})` }] : []
  const groups: Group[] = [
    {
      label: 'Órdenes',
      options: [
        ...(orders?.items ?? []).slice(0, PER_GROUP).map((o) => ({
          key: o.id,
          link: { to: '/orders/$orderId', params: { orderId: o.id } } satisfies LinkProps,
          icon: ClipboardList,
          title: (
            <span className="flex flex-wrap items-baseline gap-x-2 max-sm:flex-col">
              <span className="font-mono">{formatOrderNumber(o.number)}</span>
              <span className="font-normal">{vehicleLabel(o.vehicle)}</span>
            </span>
          ),
          detail: <PlatesAndOwner plates={o.vehicle.plates} owner={o.customer.name} />,
          side: <OrderStatusBadge status={o.status} quoteSentAt={o.quoteSentAt} />,
        })),
        ...all(orders?.total ?? 0, 'todas las órdenes', { to: '/orders', search: { q } }, ClipboardList),
      ],
    },
    {
      label: 'Vehículos',
      options: [
        ...(vehicles?.items ?? []).slice(0, PER_GROUP).map((v) => ({
          key: v.id,
          link: { to: '/vehicles', search: { q: vehicleQuery(v) } } satisfies LinkProps,
          icon: Car,
          title: vehicleLabel(v),
          detail: <PlatesAndOwner plates={v.plates} owner={v.customer.name} />,
        })),
        ...(vehicles?.total === 1
          ? vehicles.items.map((v) => ({
              key: 'fits',
              link: { to: '/lookup', search: { vehicleId: v.id } } satisfies LinkProps,
              icon: CarFront,
              title: 'Refacciones que le quedan',
              detail: vehicleLabel(v),
            }))
          : []),
        ...all(vehicles?.total ?? 0, 'todos los vehículos', { to: '/vehicles', search: { q } }, Car),
      ],
    },
    {
      label: 'Clientes',
      options: [
        ...(customers?.items ?? []).slice(0, PER_GROUP).map((c) => ({
          key: c.id,
          link: { to: '/customers/$customerId', params: { customerId: c.id } } satisfies LinkProps,
          icon: Users,
          title: c.name,
          detail: formatPhone(c.phone),
        })),
        ...all(customers?.total ?? 0, 'todos los clientes', { to: '/customers', search: { q } }, Users),
      ],
    },
    {
      label: 'Refacciones',
      options: [
        ...(parts?.items ?? []).slice(0, PER_GROUP).map((p) => ({
          key: p.id,
          link: { to: '/parts/$partId', params: { partId: p.id } } satisfies LinkProps,
          icon: Package,
          title: p.name,
          detail: [p.brand?.name, p.partNumber ?? p.code].filter(Boolean).join(' '),
          side: (
            <>
              {can(role, 'prices.see') && p.price ? <span className="block">{formatMoney(p.price)}</span> : null}
              <span className={Number(p.stock) > 0 ? 'text-muted-foreground' : 'text-destructive'}>
                {Number(p.stock) > 0 ? `${formatQuantity(p.stock)} en almacén` : 'Agotada'}
              </span>
            </>
          ),
        })),
        ...all(parts?.total ?? 0, 'todas las refacciones', { to: '/parts', search: { q } }, Package),
      ],
    },
  ]
  return groups.filter((g) => g.options.length > 0)
}

const PlatesAndOwner = ({ plates, owner }: { plates: string | null; owner: string }) => (
  <>
    {plates ? <span className="font-mono">{plates}</span> : 'Sin placas'} · {owner}
  </>
)

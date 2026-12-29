import {
  DISCOUNT_TYPES,
  formatMoney,
  formatQuantity,
  IVA_RATE_PERCENT,
  type OrderDetail,
  type OrderDiscountFormValues,
  type OrderDiscountInput,
  type OrderItem,
  type OrderPartTrack,
  orderDiscountSchema,
  STOCK_ISSUED_STATUSES,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Lock, Pencil, Plus, Trash2, Wrench, Package, PackageCheck } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { readApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { orderStockQueryOptions, useDeleteOrderItem, useSetOrderDiscount } from './api'
import { PackageDialog } from './package-dialog'
import { ItemForm } from './item-form'
import { PartSituationText } from './part-situation'
import { orderPartsQueryOptions } from './parts-api'
import { showServerErrors } from './server-errors'

type Editing = { mode: 'new'; kind: OrderItem['kind'] } | { mode: 'edit'; itemId: string } | null

const COLUMNS = 6

/** Cotización de la orden: partidas (refacciones y mano de obra), descuentos e IVA. El PDF está en el encabezado de la orden. */
export function QuoteSection({ order, editable }: { order: OrderDetail; editable: boolean }) {
  const [editing, setEditing] = useState<Editing>(null)
  const [choosing, setChoosing] = useState(false)
  const { items } = order.quote
  // Terminada o entregada: las refacciones ya salieron. Cancelada: pudo quedar alguna fuera.
  const issued = STOCK_ISSUED_STATUSES.includes(order.status)
  const { data: stock } = useQuery({ ...orderStockQueryOptions(order.id), enabled: issued || order.status === 'cancelled' })
  const inWork = order.status === 'approved' || order.status === 'in_progress'
  const { data: tracks } = useQuery({ ...orderPartsQueryOptions(order.id), enabled: inWork })
  const trackOf = new Map((inWork ? (tracks ?? []) : []).map((t) => [t.itemId, t]))
  const issuedQty = new Map((stock ?? []).filter((l) => Number(l.issued) > 0).map((l) => [l.itemId, l.issued]))

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 max-sm:px-4">
        <CardTitle>Cotización</CardTitle>
        <div role="group" aria-label="Agregar a la cotización" className="flex flex-wrap gap-2 max-sm:w-full">
          {editable ? (
            <>
              <span className="w-full text-sm text-muted-foreground sm:hidden">Agregar a la cotización</span>
              <Button variant="outline" size="sm" className="max-sm:grow" onClick={() => setEditing({ mode: 'new', kind: 'part' })}>
                <Plus className="max-sm:hidden" aria-hidden /> Refacción
              </Button>
              <Button variant="outline" size="sm" className="max-sm:grow" onClick={() => setEditing({ mode: 'new', kind: 'labor' })}>
                <Plus className="max-sm:hidden" aria-hidden /> Mano de obra
              </Button>
              <Button variant="outline" size="sm" className="max-sm:grow" onClick={() => setChoosing(true)}>
                <Plus className="max-sm:hidden" aria-hidden /> Paquete
              </Button>
              {choosing ? <PackageDialog orderId={order.id} onClose={() => setChoosing(false)} /> : null}
            </>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-6 max-sm:gap-4 max-sm:px-4">
        {issued ? (
          <p className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
            <Lock className="size-4 shrink-0" aria-hidden />
            El trabajo ya se terminó y la cotización no se puede cambiar. Si necesitas corregirla, regresa la orden a En proceso.
          </p>
        ) : null}
        {items.length === 0 && editing?.mode !== 'new' ? (
          <p className="border-t pt-4 text-sm text-muted-foreground">
            Todavía no hay nada en la cotización.{editable ? ' Agrega refacciones o mano de obra.' : null}
          </p>
        ) : (
          // Tabla cuando cabe (576 px) y, si no, un renglón por cosa con su importe a la vista. Es un solo HTML.
          <div className="@container/quote">
            <table role="table" aria-label="Cotización" className="w-full text-sm @max-xl/quote:block">
              <thead role="rowgroup" className="@max-xl/quote:sr-only">
                <tr role="row" className="border-b">
                  <Head className="text-left">Descripción</Head>
                  <Head>Cant.</Head>
                  <Head>P. unitario</Head>
                  <Head>Desc.</Head>
                  <Head>Importe</Head>
                  <Head className="w-24">
                    <span className="sr-only">Acciones</span>
                  </Head>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y @max-xl/quote:block @max-xl/quote:border-y">
                {items.map((item) => (
                  <Fragment key={item.id}>
                    {editing?.mode === 'edit' && editing.itemId === item.id ? (
                      <FormRow>
                        <ItemForm orderId={order.id} customerId={order.customerId} vehicleId={order.vehicleId} item={item} onDone={() => setEditing(null)} />
                      </FormRow>
                    ) : (
                      <ItemRow
                        orderId={order.id}
                        item={item}
                        issued={issuedQty.get(item.id) ?? null}
                        track={trackOf.get(item.id)}
                        editable={editable && editing === null}
                        onEdit={() => setEditing({ mode: 'edit', itemId: item.id })}
                      />
                    )}
                  </Fragment>
                ))}
                {editing?.mode === 'new' ? (
                  <FormRow>
                    <ItemForm key={editing.kind} orderId={order.id} customerId={order.customerId} vehicleId={order.vehicleId} kind={editing.kind} onDone={() => setEditing(null)} />
                  </FormRow>
                ) : null}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-6 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)] max-sm:gap-3">
          <DiscountEditor order={order} editable={editable} />
          <Totals order={order} />
        </div>
      </CardContent>
    </Card>
  )
}

function Head({ className, ...props }: React.ComponentProps<'th'>) {
  return <th role="columnheader" scope="col" className={cn('h-10 px-2 text-right font-medium whitespace-nowrap', className)} {...props} />
}

function Cell({ className, ...props }: React.ComponentProps<'td'>) {
  return <td role="cell" className={cn('@xl/quote:p-2 @xl/quote:text-right @xl/quote:whitespace-nowrap', className)} {...props} />
}

function FormRow({ children }: { children: React.ReactNode }) {
  return (
    <tr role="row" className="@max-xl/quote:block">
      <td role="cell" colSpan={COLUMNS} className="py-3 @max-xl/quote:block">
        {children}
      </td>
    </tr>
  )
}

function ItemRow({
  orderId,
  item,
  issued,
  track,
  editable,
  onEdit,
}: {
  orderId: string
  item: OrderItem
  /** Cantidad que salió del almacén por esta partida. */
  issued: string | null
  /** Situación de la refacción, si la orden está aprobada. */
  track?: OrderPartTrack
  editable: boolean
  onEdit: () => void
}) {
  const remove = useDeleteOrderItem(orderId)
  const [confirming, setConfirming] = useState(false)
  const hourly = item.laborMode === 'hourly'
  const Icon = item.kind === 'part' ? Package : Wrench

  async function onDelete() {
    try {
      await remove.mutateAsync(item.id)
      toast.success('Se quitó de la cotización')
    } catch (err) {
      toast.error(readApiError(err).message)
      setConfirming(false)
    }
  }

  const discount = toHundredths(item.discountPercent) ? `${formatQuantity(item.discountPercent)}%` : null
  const situation =
    track || issued ? (
      <>
        {track ? <PartSituationText part={track} /> : null}
        {issued ? (
          <span className="inline-flex items-center gap-1 text-xs text-success">
            <PackageCheck className="size-3.5" aria-hidden /> Salió del almacén
            {formatQuantity(issued) !== formatQuantity(item.quantity) ? ` (${formatQuantity(issued)})` : ''}
          </span>
        ) : null}
      </>
    ) : null

  return (
    <tr
      role="row"
      className="transition-colors @xl/quote:hover:bg-muted/50 @max-xl/quote:grid @max-xl/quote:grid-cols-[auto_auto_minmax(0,1fr)_auto] @max-xl/quote:items-baseline @max-xl/quote:py-3"
    >
      {/* En renglones, la descripción y la situación de la pieza se acomodan por separado. */}
      <td role="cell" className="@max-xl/quote:contents @xl/quote:p-2">
        <div className="flex items-start gap-2 @max-xl/quote:col-span-3 @max-xl/quote:gap-3 @max-xl/quote:text-base @max-xl/quote:font-medium">
          <Icon
            className="mt-0.5 size-4 shrink-0 text-muted-foreground @max-xl/quote:mt-1"
            role="img"
            aria-label={item.kind === 'part' ? 'Refacción' : 'Mano de obra'}
          />
          <span className="min-w-0 wrap-anywhere">{item.description}</span>
        </div>
        {situation ? (
          <div className="ml-6 flex flex-wrap gap-x-2 @max-xl/quote:col-span-3 @max-xl/quote:col-start-1 @max-xl/quote:row-start-3 @max-xl/quote:ml-7">
            {situation}
          </div>
        ) : null}
      </td>
      <Cell className="tabular-nums @max-xl/quote:row-start-2 @max-xl/quote:ml-7 @max-xl/quote:text-muted-foreground">
        {formatQuantity(item.quantity)}
        {hourly ? ' h' : ''}
        <span className="@xl/quote:hidden" aria-hidden>
          &nbsp;×&nbsp;
        </span>
      </Cell>
      <Cell className="tabular-nums @max-xl/quote:row-start-2 @max-xl/quote:text-muted-foreground">
        {formatMoney(item.unitPrice)}
        {hourly ? <span className="text-muted-foreground">/h</span> : null}
      </Cell>
      <Cell className="tabular-nums @max-xl/quote:row-start-2 @max-xl/quote:pl-3 @max-xl/quote:empty:hidden">
        {discount ? (
          <>
            {discount}
            <span className="@xl/quote:hidden"> de descuento</span>
          </>
        ) : null}
      </Cell>
      <Cell className="font-medium tabular-nums @max-xl/quote:col-start-4 @max-xl/quote:row-start-1 @max-xl/quote:pl-3 @max-xl/quote:text-right @max-xl/quote:text-base @max-xl/quote:font-semibold">
        {formatMoney(item.netAmount)}
      </Cell>
      <Cell
        className={cn(
          '@max-xl/quote:empty:hidden',
          confirming
            ? '@max-xl/quote:col-span-full @max-xl/quote:row-start-4 @max-xl/quote:mt-2'
            : '@max-xl/quote:col-start-4 @max-xl/quote:row-span-2 @max-xl/quote:row-start-2 @max-xl/quote:-mr-3 @max-xl/quote:self-end @max-xl/quote:justify-self-end',
        )}
      >
        {!editable ? null : confirming ? (
          <span className="flex items-center justify-end gap-2">
            <span className="mr-auto text-sm @max-xl/quote:ml-7">¿La quitas?</span>
            <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
              No
            </Button>
            <Button variant="destructive" size="sm" disabled={remove.isPending} onClick={onDelete}>
              Sí, quitar
            </Button>
          </span>
        ) : (
          <span className="inline-flex text-muted-foreground">
            <Button variant="ghost" size="icon" aria-label={`Editar ${item.description}`} onClick={onEdit}>
              <Pencil aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" aria-label={`Quitar ${item.description}`} onClick={() => setConfirming(true)}>
              <Trash2 aria-hidden />
            </Button>
          </span>
        )}
      </Cell>
    </tr>
  )
}

function Totals({ order }: { order: OrderDetail }) {
  const t = order.quote.totals
  const rows: [string, string][] = [
    ['Subtotal', formatMoney(t.subtotal)],
    ...(toHundredths(t.itemDiscounts) ? [['Descuento por renglón', `-${formatMoney(t.itemDiscounts)}`] as [string, string]] : []),
    ...(toHundredths(t.orderDiscount) ? [['Descuento general', `-${formatMoney(t.orderDiscount)}`] as [string, string]] : []),
    [`IVA ${IVA_RATE_PERCENT}%`, formatMoney(t.tax)],
  ]
  return (
    <dl className="grid min-w-64 sm:ml-auto grid-cols-[1fr_auto] gap-x-8 gap-y-1.5 text-sm" aria-label="Totales">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right tabular-nums">{value}</dd>
        </div>
      ))}
      <div className="col-span-2 mt-1 grid grid-cols-subgrid border-t pt-2 text-base font-semibold max-sm:pt-3 max-sm:text-lg">
        <dt>Total</dt>
        <dd className="text-right tabular-nums">{formatMoney(t.total)}</dd>
      </div>
    </dl>
  )
}

const DISCOUNT_LABELS = { none: 'Sin descuento', percent: 'Porcentaje', amount: 'Monto' } as const

/** Descuento general: se aplica al subtotal ya con los descuentos por partida, antes del IVA. */
function DiscountEditor({ order, editable }: { order: OrderDetail; editable: boolean }) {
  const [open, setOpen] = useState(false)
  const current = order.quote.discount
  const setDiscount = useSetOrderDiscount(order.id)
  const form = useForm<OrderDiscountFormValues, unknown, OrderDiscountInput>({
    resolver: zodResolver(orderDiscountSchema),
    values: current.type === 'none' ? { type: 'none' } : { type: current.type, value: current.value },
  })
  const type = form.watch('type')
  const valueError = (form.formState.errors as { value?: { message?: string } }).value?.message

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      await setDiscount.mutateAsync(data)
      toast.success(data.type === 'none' ? 'Descuento quitado' : 'Descuento aplicado')
      setOpen(false)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  const summary =
    current.type === 'percent'
      ? `Descuento general: ${formatQuantity(current.value)}%`
      : current.type === 'amount'
        ? `Descuento general: ${formatMoney(current.value)}`
        : 'Sin descuento general'

  if (!open) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground max-sm:justify-between">
        {summary}
        {editable ? (
          <Button variant="link" size="sm" className="px-0" onClick={() => setOpen(true)}>
            {current.type === 'none' ? 'Agregar descuento' : 'Cambiar descuento'}
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Descuento general" className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Tipo de descuento">
          {(['none', ...DISCOUNT_TYPES] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => form.setValue('type', t)}
              className="rounded-sm px-3 py-1 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring touch:min-h-11 aria-checked:bg-primary aria-checked:text-primary-foreground"
            >
              {DISCOUNT_LABELS[t]}
            </button>
          ))}
        </div>
        {type !== 'none' ? (
          <Input
            aria-label={type === 'percent' ? 'Porcentaje de descuento' : 'Monto de descuento'}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            placeholder={type === 'percent' ? '10' : '500'}
            className="w-28"
            aria-invalid={!!valueError}
            {...form.register('value')}
          />
        ) : null}
        <Button type="submit" size="sm" disabled={form.formState.isSubmitting}>
          Aplicar
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
      {valueError ? <p className="text-sm text-destructive">{valueError}</p> : null}
    </form>
  )
}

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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { readApiError } from '@/lib/api'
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
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Cotización</CardTitle>
        <div className="flex flex-wrap gap-2">
          {editable ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setEditing({ mode: 'new', kind: 'part' })}>
                <Plus aria-hidden /> Refacción
              </Button>
              <Button variant="outline" size="sm" onClick={() => setEditing({ mode: 'new', kind: 'labor' })}>
                <Plus aria-hidden /> Mano de obra
              </Button>
              <Button variant="outline" size="sm" onClick={() => setChoosing(true)}>
                <Plus aria-hidden /> Paquete
              </Button>
              {choosing ? <PackageDialog orderId={order.id} onClose={() => setChoosing(false)} /> : null}
            </>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        {issued ? (
          <p className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
            <Lock className="size-4 shrink-0" aria-hidden />
            El trabajo ya se terminó y la cotización no se puede cambiar. Si necesitas corregirla, regresa la orden a En proceso.
          </p>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Descripción</TableHead>
              <TableHead className="text-right">Cant.</TableHead>
              <TableHead className="text-right">P. unitario</TableHead>
              <TableHead className="text-right">Desc.</TableHead>
              <TableHead className="text-right">Importe</TableHead>
              <TableHead className="w-20">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && editing?.mode !== 'new' ? (
              <TableRow>
                <TableCell colSpan={COLUMNS} className="h-20 text-center text-muted-foreground">
                  Todavía no hay nada en la cotización.
                  {editable ? ' Agrega refacciones o mano de obra.' : null}
                </TableCell>
              </TableRow>
            ) : null}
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
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-start justify-between gap-6">
          <DiscountEditor order={order} editable={editable} />
          <Totals order={order} />
        </div>
      </CardContent>
    </Card>
  )
}

function FormRow({ children }: { children: React.ReactNode }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={COLUMNS} className="py-3 whitespace-normal">
        {children}
      </TableCell>
    </TableRow>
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
      toast.success('Partida eliminada')
    } catch (err) {
      toast.error(readApiError(err).message)
      setConfirming(false)
    }
  }

  return (
    <TableRow>
      <TableCell className="whitespace-normal">
        <div className="flex items-start gap-2">
          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label={item.kind === 'part' ? 'Refacción' : 'Mano de obra'} />
          <span>
            {item.description}
            {track ? <PartSituationText part={track} className="ml-2" /> : null}
            {issued ? (
              <span className="ml-2 inline-flex items-center gap-1 text-xs text-success">
                <PackageCheck className="size-3.5" aria-hidden /> Salió del almacén
                {formatQuantity(issued) !== formatQuantity(item.quantity) ? ` (${formatQuantity(issued)})` : ''}
              </span>
            ) : null}
          </span>
        </div>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatQuantity(item.quantity)}
        {hourly ? ' h' : ''}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(item.unitPrice)}
        {hourly ? <span className="text-muted-foreground">/h</span> : null}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {toHundredths(item.discountPercent) ? `${formatQuantity(item.discountPercent)}%` : ''}
      </TableCell>
      <TableCell className="text-right font-medium tabular-nums">{formatMoney(item.netAmount)}</TableCell>
      <TableCell className="text-right whitespace-nowrap">
        {editable ? (
          confirming ? (
            <span className="flex justify-end gap-1">
              <Button variant="destructive" size="sm" disabled={remove.isPending} onClick={onDelete}>
                Borrar
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                No
              </Button>
            </span>
          ) : (
            <>
              <Button variant="ghost" size="icon" aria-label={`Editar ${item.description}`} onClick={onEdit}>
                <Pencil aria-hidden />
              </Button>
              <Button variant="ghost" size="icon" aria-label={`Borrar ${item.description}`} onClick={() => setConfirming(true)}>
                <Trash2 aria-hidden />
              </Button>
            </>
          )
        ) : null}
      </TableCell>
    </TableRow>
  )
}

function Totals({ order }: { order: OrderDetail }) {
  const t = order.quote.totals
  const rows: [string, string][] = [
    ['Subtotal', formatMoney(t.subtotal)],
    ...(toHundredths(t.itemDiscounts) ? [['Descuento en partidas', `-${formatMoney(t.itemDiscounts)}`] as [string, string]] : []),
    ...(toHundredths(t.orderDiscount) ? [['Descuento global', `-${formatMoney(t.orderDiscount)}`] as [string, string]] : []),
    [`IVA ${IVA_RATE_PERCENT}%`, formatMoney(t.tax)],
  ]
  return (
    <dl className="ml-auto grid min-w-64 grid-cols-[1fr_auto] gap-x-8 gap-y-1.5 text-sm" aria-label="Totales">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right tabular-nums">{value}</dd>
        </div>
      ))}
      <div className="col-span-2 mt-1 grid grid-cols-subgrid border-t pt-2 text-base font-semibold">
        <dt>Total</dt>
        <dd className="text-right tabular-nums">{formatMoney(t.total)}</dd>
      </div>
    </dl>
  )
}

const DISCOUNT_LABELS = { none: 'Sin descuento', percent: 'Porcentaje', amount: 'Monto' } as const

/** Descuento global: se aplica al subtotal ya con los descuentos por partida, antes del IVA. */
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
      ? `Descuento global: ${formatQuantity(current.value)}%`
      : current.type === 'amount'
        ? `Descuento global: ${formatMoney(current.value)}`
        : 'Sin descuento global'

  if (!open) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {summary}
        {editable ? (
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setOpen(true)}>
            {current.type === 'none' ? 'Agregar' : 'Cambiar'}
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Descuento global" className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Tipo de descuento">
          {(['none', ...DISCOUNT_TYPES] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => form.setValue('type', t)}
              className="rounded-sm px-3 py-1 text-sm hover:bg-muted aria-checked:bg-primary aria-checked:text-primary-foreground"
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

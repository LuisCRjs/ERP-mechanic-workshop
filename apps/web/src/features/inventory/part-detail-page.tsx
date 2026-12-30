import {
  ADJUSTMENT_REASON_LABELS,
  ADJUSTMENT_REASONS,
  type AdjustmentFormValues,
  type AdjustmentInput,
  adjustmentInputSchema,
  formatCost,
  formatMoney,
  formatPartQuantity,
  formatQuantity,
  formatReceiptNumber,
  PART_ORIGIN_LABELS,
  PART_REFERENCE_KIND_LABELS,
  PART_UNIT_LABELS,
  type Part,
  STOCK_MOVEMENT_TYPE_LABELS,
  formatOrderNumber,
  can,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Pencil, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { DataList, InRows, rowLinkClass, SubLine } from '@/components/data-list'
import { Pager } from '@/components/pager'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCurrentUser } from '@/features/auth/session'
import { SatKey } from '@/features/sat/sat-key-field'
import { showServerErrors } from '@/features/orders/server-errors'
import { ApplicationsSection } from './applications-section'
import { EquivalentsSection } from './equivalents-section'
import { PartSuppliersSection } from '@/features/suppliers/part-suppliers-section'
import { movementsQueryOptions, useAdjustStock } from './api'
import { StockText } from './stock-text'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })

export function PartDetailPage({ part }: { part: Part }) {
  const me = useCurrentUser()
  const showPrices = can(me.role, 'prices.see')
  const [adjusting, setAdjusting] = useState(false)

  const facts: [string, React.ReactNode][] = [
    ['Marca', part.brand?.name ?? '—'],
    ['Número de parte', part.partNumber ?? '—'],
    ['Categoría', part.category?.name ?? '—'],
    ['Tipo', part.origin ? PART_ORIGIN_LABELS[part.origin] : '—'],
    ['Unidad', PART_UNIT_LABELS[part.unit]],
    ['Ubicación', part.shelfLocation ?? '—'],
    ['Hay', <StockText key="s" part={part} />],
    ['Mínimo', part.minStock ? formatPartQuantity(part.minStock, part.unit) : '—'],
    ['Código de barras', part.barcode ?? '—'],
    ...(showPrices ? ([['Último costo', part.lastCost ? formatCost(part.lastCost) : '—']] as [string, string][]) : []),
    ['Clave del SAT', part.satProductKey ? <SatKey key="sat" catalog="part" value={part.satProductKey} /> : '—'],
    ['Unidad del SAT', part.satUnitKey ? <SatKey key="sat-unit" catalog="unit" value={part.satUnitKey} /> : '—'],
  ]

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div>
        <Link to="/parts" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline touch:min-h-11 justify-self-start">
          <ArrowLeft className="size-4" aria-hidden /> Refacciones
        </Link>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-muted-foreground">{part.code}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {part.name} {part.active ? null : <span className="text-base font-normal text-muted-foreground">(dada de baja)</span>}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(me.role, 'inventory.manage') ? (
            <Button variant="outline" onClick={() => setAdjusting(true)}>
              <SlidersHorizontal aria-hidden /> Corregir cuántas hay
            </Button>
          ) : null}
          {can(me.role, 'inventory.edit') ? (
            <Button asChild>
              <Link to="/parts/$partId/edit" params={{ partId: part.id }}>
                <Pencil aria-hidden /> Editar
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <dl className="grid gap-x-6 gap-y-3 rounded-xl border bg-card p-4 text-sm shadow-xs max-sm:grid-cols-2 sm:grid-cols-3 sm:px-5">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium wrap-anywhere">{v}</dd>
          </div>
        ))}
      </dl>

      {showPrices && part.prices.length > 0 ? (
        <section className="grid gap-2">
          <h2 className="font-medium">Precios (sin IVA)</h2>
          <div className="flex flex-wrap gap-3">
            {part.prices.map((p) => (
              <div key={p.priceListId} className="rounded-lg border bg-background px-4 py-2 text-sm">
                <div className="text-muted-foreground">{p.priceListName}</div>
                <div className="text-lg font-semibold tabular-nums">{formatMoney(p.price)}</div>
                <div className="text-xs text-muted-foreground">
                  {p.marginPercent !== null ? `Margen ${formatQuantity(p.marginPercent)}%` : 'Precio fijo'}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {part.references.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Números que reemplaza ({part.references.length})</summary>
          <ul className="mt-2 flex flex-wrap gap-2">
            {part.references.map((r) => (
              <li key={r.id} className="rounded-md border bg-background px-3 py-1">
                <span className="text-muted-foreground">{PART_REFERENCE_KIND_LABELS[r.kind]}:</span>{' '}
                {r.brandName ? `${r.brandName} ` : null}
                <span className="font-mono">{r.number}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <ApplicationsSection part={part} canEdit={can(me.role, 'inventory.edit')} />
      {can(me.role, 'inventory.edit') ? <PartSuppliersSection part={part} showPrices={showPrices} /> : null}
      <EquivalentsSection part={part} showPrices={showPrices} canEdit={can(me.role, 'inventory.edit')} />
      {can(me.role, 'inventory.edit') ? <Movements part={part} showPrices={showPrices} /> : null}
      {part.notes ? <p className="text-sm whitespace-pre-line text-muted-foreground">{part.notes}</p> : null}

      <AdjustDialog part={part} open={adjusting} onClose={() => setAdjusting(false)} />
    </div>
  )
}

function Movements({ part, showPrices }: { part: Part; showPrices: boolean }) {
  const [page, setPage] = useState(1)
  const { data, status } = useQuery(movementsQueryOptions(part.id, page))
  return (
    <section className="grid grid-cols-1 gap-2">
      <h2 className="font-medium">Movimientos</h2>
      <DataList
        label="Movimientos"
        rows={data?.items}
        rowKey={(m) => m.id}
        status={status}
        errorMessage="No se pudieron cargar los movimientos."
        empty="Todavía no hay movimientos."
        columns={[
          {
            header: 'Movimiento',
            slot: 'title',
            cell: (m) => (
              <>
                {STOCK_MOVEMENT_TYPE_LABELS[m.type]}{' '}
                {m.receipt ? (
                  <Link to="/receipts/$receiptId" params={{ receiptId: m.receipt.id }} className={`${rowLinkClass} font-mono`}>
                    {formatReceiptNumber(m.receipt.number)}
                  </Link>
                ) : m.order ? (
                  <Link to="/orders/$orderId" params={{ orderId: m.order.id }} className={`${rowLinkClass} font-mono`}>
                    {formatOrderNumber(m.order.number)}
                  </Link>
                ) : null}
                {m.reason ? <SubLine>{ADJUSTMENT_REASON_LABELS[m.reason]}</SubLine> : null}
                {m.note ? <SubLine>{m.note}</SubLine> : null}
              </>
            ),
          },
          { header: 'Fecha', slot: 'detail', className: '@2xl/list:whitespace-nowrap', cell: (m) => dateTime.format(m.createdAt) },
          {
            header: 'Cantidad',
            slot: 'amount',
            align: 'right',
            cell: (m) => (
              <>
                {Number(m.quantity) > 0 ? '+' : ''}
                {formatPartQuantity(m.quantity, part.unit)}
              </>
            ),
          },
          {
            header: 'Quedaron',
            slot: 'side',
            align: 'right',
            cell: (m) => (
              <>
                <InRows>Quedaron </InRows>
                {formatQuantity(m.balance)}
              </>
            ),
          },
          showPrices && {
            header: 'Costo',
            slot: 'extra',
            align: 'right',
            cell: (m) => (
              <>
                <InRows>Costo </InRows>
                {formatCost(m.unitCost)}
              </>
            ),
          },
          { header: 'Quién', slot: 'extra', cell: (m) => m.createdBy.name },
        ]}
      />
      {data ? <Pager total={data.total} page={data.page} perPage={data.perPage} noun={['movimiento', 'movimientos']} onPage={setPage} /> : null}
    </section>
  )
}

function AdjustDialog({ part, open, onClose }: { part: Part; open: boolean; onClose: () => void }) {
  const adjust = useAdjustStock(part.id)
  const form = useForm<AdjustmentFormValues, unknown, AdjustmentInput>({
    resolver: zodResolver(adjustmentInputSchema),
    defaultValues: { direction: 'out', quantity: '', reason: 'count_difference', note: '' },
  })
  const {
    register,
    formState: { errors, isSubmitting },
  } = form

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const updated = await adjust.mutateAsync(data)
      toast.success(`Ahora hay ${formatPartQuantity(updated.stock, updated.unit)}`)
      if (Number(updated.stock) < 0) toast.warning('Quedó en menos de cero: revisa si falta una entrada')
      form.reset()
      onClose()
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Corregir cuántas hay</DialogTitle>
          <DialogDescription>
            {part.name}: hay {formatPartQuantity(part.stock, part.unit)} según el sistema.
          </DialogDescription>
        </DialogHeader>
        <form id="adjust-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field id="adjust-direction" label="Movimiento" error={errors.direction?.message}>
            <NativeSelect id="adjust-direction" {...register('direction')}>
              <option value="out">Sale (resta)</option>
              <option value="in">Entra (suma)</option>
            </NativeSelect>
          </Field>
          <Field id="adjust-quantity" label="Cantidad" error={errors.quantity?.message}>
            <Input id="adjust-quantity" inputMode="decimal" autoComplete="off" autoFocus aria-invalid={!!errors.quantity} {...register('quantity')} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="adjust-reason" label="Motivo" error={errors.reason?.message}>
              <NativeSelect id="adjust-reason" {...register('reason')}>
                {ADJUSTMENT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {ADJUSTMENT_REASON_LABELS[r]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="adjust-note" label="Nota (opcional)" error={errors.note?.message}>
              <Input id="adjust-note" autoComplete="off" {...register('note')} />
            </Field>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" type="button" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="adjust-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Ajustar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

import {
  ADJUSTMENT_REASON_LABELS,
  ADJUSTMENT_REASONS,
  type AdjustmentFormValues,
  type AdjustmentInput,
  adjustmentInputSchema,
  formatCost,
  formatMoney,
  formatQuantity,
  formatReceiptNumber,
  PART_ORIGIN_LABELS,
  PART_REFERENCE_KIND_LABELS,
  PART_UNIT_LABELS,
  type Part,
  STOCK_MOVEMENT_TYPE_LABELS,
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
import { Pager } from '@/components/pager'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/session'
import { showServerErrors } from '@/features/orders/server-errors'
import { ApplicationsSection } from './applications-section'
import { equivalentsQueryOptions, movementsQueryOptions, useAdjustStock } from './api'
import { MessageRow, StockCell } from './parts-page'
import { canEditInventory, canManageInventory, canSeePrices } from './permissions'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })

export function PartDetailPage({ part }: { part: Part }) {
  const me = useCurrentUser()
  const showPrices = canSeePrices(me.role)
  const [adjusting, setAdjusting] = useState(false)

  const facts: [string, React.ReactNode][] = [
    ['Marca', part.brand?.name ?? '—'],
    ['Número de parte', part.partNumber ?? '—'],
    ['Categoría', part.category?.name ?? '—'],
    ['Tipo', part.origin ? PART_ORIGIN_LABELS[part.origin] : '—'],
    ['Unidad', PART_UNIT_LABELS[part.unit]],
    ['Ubicación', part.shelfLocation ?? '—'],
    ['Existencia', <StockCell key="s" stock={part.stock} minStock={part.minStock} />],
    ['Mínimo', part.minStock ? formatQuantity(part.minStock) : '—'],
    ['Código de barras', part.barcode ?? '—'],
    ...(showPrices ? ([['Último costo', part.lastCost ? formatCost(part.lastCost) : '—']] as [string, string][]) : []),
    ['Claves SAT', [part.satProductKey, part.satUnitKey].filter(Boolean).join(' · ') || '—'],
  ]

  return (
    <div className="grid gap-6">
      <div>
        <Link to="/parts" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Refacciones
        </Link>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-muted-foreground">{part.code}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {part.name} {part.active ? null : <span className="text-base font-normal text-muted-foreground">(inactiva)</span>}
          </h1>
        </div>
        <div className="flex gap-2">
          {canManageInventory(me.role) ? (
            <Button variant="outline" onClick={() => setAdjusting(true)}>
              <SlidersHorizontal aria-hidden /> Ajustar existencia
            </Button>
          ) : null}
          {canEditInventory(me.role) ? (
            <Button asChild>
              <Link to="/parts/$partId/edit" params={{ partId: part.id }}>
                <Pencil aria-hidden /> Editar
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-background p-4 text-sm sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium">{v}</dd>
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
        <section className="grid gap-2">
          <h2 className="font-medium">Números que reemplaza</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {part.references.map((r) => (
              <li key={r.id} className="rounded-md border bg-background px-3 py-1">
                <span className="text-muted-foreground">{PART_REFERENCE_KIND_LABELS[r.kind]}:</span>{' '}
                {r.brandName ? `${r.brandName} ` : null}
                <span className="font-mono">{r.number}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ApplicationsSection part={part} canEdit={canEditInventory(me.role)} />
      <Equivalents part={part} showPrices={showPrices} />
      {canEditInventory(me.role) ? <Movements part={part} showPrices={showPrices} /> : null}
      {part.notes ? <p className="text-sm whitespace-pre-line text-muted-foreground">{part.notes}</p> : null}

      <AdjustDialog part={part} open={adjusting} onClose={() => setAdjusting(false)} />
    </div>
  )
}

function Equivalents({ part, showPrices }: { part: Part; showPrices: boolean }) {
  const { data, isPending } = useQuery(equivalentsQueryOptions(part.id))
  return (
    <section className="grid gap-2">
      <h2 className="font-medium">Equivalentes</h2>
      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Refacción</TableHead>
              <TableHead className="text-right">Existencia</TableHead>
              {showPrices ? <TableHead className="text-right">Precio</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={3}>Cargando…</MessageRow>
            ) : !data?.length ? (
              <MessageRow columns={3}>Sin equivalentes: agrega el número original para encontrarlos.</MessageRow>
            ) : (
              data.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <Link to="/parts/$partId" params={{ partId: p.id }} className="font-medium hover:underline">
                      {[p.brand?.name, p.partNumber].filter(Boolean).join(' ') || p.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {p.name}
                      {p.active ? null : ' · inactiva'}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <StockCell stock={p.stock} minStock={p.minStock} />
                  </TableCell>
                  {showPrices ? <TableCell className="text-right tabular-nums">{p.price ? formatMoney(p.price) : '—'}</TableCell> : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

function Movements({ part, showPrices }: { part: Part; showPrices: boolean }) {
  const [page, setPage] = useState(1)
  const { data, isPending } = useQuery(movementsQueryOptions(part.id, page))
  const columns = showPrices ? 6 : 5
  return (
    <section className="grid gap-2">
      <h2 className="font-medium">Movimientos</h2>
      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Movimiento</TableHead>
              <TableHead className="text-right">Cantidad</TableHead>
              <TableHead className="text-right">Existencia</TableHead>
              {showPrices ? <TableHead className="text-right">Costo</TableHead> : null}
              <TableHead>Usuario</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={columns}>Cargando…</MessageRow>
            ) : !data?.items.length ? (
              <MessageRow columns={columns}>Sin movimientos.</MessageRow>
            ) : (
              data.items.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap">{dateTime.format(m.createdAt)}</TableCell>
                  <TableCell>
                    {STOCK_MOVEMENT_TYPE_LABELS[m.type]}
                    {m.receipt ? (
                      <>
                        {' '}
                        <Link to="/receipts/$receiptId" params={{ receiptId: m.receipt.id }} className="font-mono text-xs hover:underline">
                          {formatReceiptNumber(m.receipt.number)}
                        </Link>
                      </>
                    ) : null}
                    {m.reason ? <div className="text-xs text-muted-foreground">{ADJUSTMENT_REASON_LABELS[m.reason]}</div> : null}
                    {m.note ? <div className="text-xs text-muted-foreground">{m.note}</div> : null}
                  </TableCell>
                  <TableCell className={`text-right tabular-nums ${Number(m.quantity) < 0 ? 'text-destructive' : ''}`}>
                    {Number(m.quantity) > 0 ? '+' : ''}
                    {formatQuantity(m.quantity)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatQuantity(m.balance)}</TableCell>
                  {showPrices ? <TableCell className="text-right tabular-nums">{formatCost(m.unitCost)}</TableCell> : null}
                  <TableCell>{m.createdBy.name}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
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
      toast.success(`Existencia: ${formatQuantity(updated.stock)}`)
      if (Number(updated.stock) < 0) toast.warning('La existencia quedó negativa')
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
          <DialogTitle>Ajustar existencia</DialogTitle>
          <DialogDescription>
            {part.name} · existencia actual {formatQuantity(part.stock)} {PART_UNIT_LABELS[part.unit].toLowerCase()}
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

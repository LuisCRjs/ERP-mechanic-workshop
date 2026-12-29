import {
  type ChangeOrderStatusFormValues,
  type ChangeOrderStatusInput,
  changeOrderStatusSchema,
  formatMoney,
  formatOrderNumber,
  formatPartQuantity,
  fromHundredths,
  isPartReady,
  formatQuantity,
  ORDER_STATUS_LABELS,
  type OrderDetail,
  type OrderStockLine,
  statusBlocker,
  type StatusChange,
  statusChangeLabel,
  stockEffect,
  toHundredths,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, PackageMinus, PackagePlus } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { readApiError } from '@/lib/api'
import { itemDraftsQueryOptions, orderStockQueryOptions, ordersKeys, useChangeOrderStatus } from './api'
import { PartSituationText } from './part-situation'
import { orderPartsQueryOptions } from './parts-api'
import { showServerErrors } from './server-errors'

const DESCRIPTIONS: Record<StatusChange['kind'], (from: string, to: string) => string> = {
  forward: (from, to) => `La orden pasará de ${from} a ${to}.`,
  back: (from, to) => `La orden regresará de ${from} a ${to}.`,
  cancel: () => 'La orden se cierra y ya no se podrá cambiar nada en ella.',
  reopen: (from, to) => `La orden dejará de estar ${from.toLowerCase()} y volverá a ${to}.`,
}

/** Confirmación del cambio de estado, con motivo (obligatorio al cancelar o reabrir) o nota opcional. */
export function StatusDialog({
  order,
  change,
  onClose,
  onCollect,
}: {
  order: OrderDetail
  change: StatusChange | null
  onClose: () => void
  /** Si debe al entregar, ofrece cobrarle antes. */
  onCollect?: () => void
}) {
  const qc = useQueryClient()
  const me = useCurrentUser()
  const mutation = useChangeOrderStatus(order.id)
  const balance = toHundredths(order.balance)
  // Entregar con saldo: solo el Administrador (a crédito) y con motivo.
  const credit = change?.to === 'delivered' && balance > 0
  const reasonRequired = !!change?.reasonRequired || credit
  const effect = change ? stockEffect(order.status, change.to) : null
  const { data: stock } = useQuery({ ...orderStockQueryOptions(order.id), enabled: !!effect })
  // El mostrador sí puede terminarla con piezas pendientes, pero se le avisa.
  const finishing = effect === 'issue'
  const { data: tracks } = useQuery({ ...orderPartsQueryOptions(order.id), enabled: finishing })
  const notReady = finishing ? (tracks ?? []).filter((t) => !isPartReady(t.situation)) : []
  const { data: drafts } = useQuery({ ...itemDraftsQueryOptions(order.id), enabled: finishing })
  const blocker = change
    ? statusBlocker({ from: order.status, to: change.to }, me.role, {
        diagnosis: order.diagnosis,
        pendingDrafts: (drafts ?? []).filter((d) => d.dismissReason === null).map((d) => d.description),
        missingParts: notReady.map((t) => t.description),
        timerStale: false,
        balance: order.balance,
        invoice: order.invoice,
      })
    : null
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ChangeOrderStatusFormValues, unknown, ChangeOrderStatusInput>({
    resolver: zodResolver(changeOrderStatusSchema),
  })

  // `from` y `to` no tienen campo en pantalla: van en los valores del formulario.
  useEffect(() => {
    if (change) {
      const ask = stockEffect(order.status, change.to) === 'ask'
      reset({ from: order.status, to: change.to, reason: '', returnItemIds: ask ? [] : undefined })
    }
  }, [change, order.status, reset])
  const returnItemIds = watch('returnItemIds') ?? []

  const onSubmit = handleSubmit(async (data) => {
    if (credit && !data.reason) {
      setError('reason', { message: 'Escribe el motivo para entregarla a crédito' })
      return
    }
    try {
      const updated = await mutation.mutateAsync(data)
      toast.success(`${formatOrderNumber(updated.number)}: ${ORDER_STATUS_LABELS[updated.status]}`)
      onClose()
    } catch (err) {
      const { status, message } = readApiError(err)
      if (status === 409) {
        // Otra persona la movió o ya no admite el cambio: se muestra su estado real.
        toast.error(message)
        void qc.invalidateQueries({ queryKey: ordersKeys.detail(order.id) })
        void qc.invalidateQueries({ queryKey: ordersKeys.history(order.id) })
        void qc.invalidateQueries({ queryKey: ordersKeys.drafts })
        onClose()
        return
      }
      showServerErrors(err, setError)
    }
  })

  const destructive = change?.kind === 'cancel'
  const from = ORDER_STATUS_LABELS[order.status]
  const to = change ? ORDER_STATUS_LABELS[change.to] : ''

  return (
    <Dialog open={!!change} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {change ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {statusChangeLabel(change)} {formatOrderNumber(order.number)}
              </DialogTitle>
              <DialogDescription>{DESCRIPTIONS[change.kind](from, to)}</DialogDescription>
            </DialogHeader>
            <form id="status-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
              {credit ? (
                <div className="grid gap-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  <p className="flex items-center gap-2 font-medium text-destructive">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    Falta cobrar {formatMoney(order.balance)}
                  </p>
                  <p className="text-muted-foreground">
                    {blocker?.code === 'balance'
                      ? 'Registra el cobro antes de entregar. Solo el Administrador puede entregarla a crédito.'
                      : 'El cliente se lleva el vehículo y queda debiendo; lo verás en Por cobrar. Escribe el motivo.'}
                  </p>
                </div>
              ) : null}
              {change.kind === 'cancel' && balance < toHundredths(order.total) ? (
                <p className="rounded-md border p-3 text-sm text-muted-foreground">
                  Tiene {formatMoney(fromHundredths(toHundredths(order.total) - balance))} cobrados: después de cancelar,
                  registra la devolución en Cobros.
                </p>
              ) : null}
              {blocker?.code === 'drafts' || blocker?.code === 'invoice' ? (
                <p role="alert" className="flex items-center gap-2 rounded-md border border-warning/40 p-3 text-sm font-medium text-warning">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  {blocker.message}
                </p>
              ) : null}
              {notReady.length ? (
                <div className="grid gap-1 rounded-md border border-warning/40 p-3 text-sm">
                  <p className="flex items-center gap-2 font-medium text-warning">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    {notReady.length === 1 ? 'Falta que llegue una pieza' : `Falta que lleguen ${notReady.length} piezas`}
                  </p>
                  <ul>
                    {notReady.map((t) => (
                      <li key={t.itemId}>
                        {t.description}: <PartSituationText part={t} className="text-sm" />
                      </li>
                    ))}
                  </ul>
                  <p className="text-muted-foreground">Si ya están puestas, primero márcalas con “Ya llegó” en la pestaña Trabajo.</p>
                </div>
              ) : null}
              {effect && stock ? (
                <StockChanges
                  effect={effect}
                  lines={stock}
                  selected={returnItemIds}
                  onToggle={(itemId, on) =>
                    setValue('returnItemIds', on ? [...returnItemIds, itemId] : returnItemIds.filter((x) => x !== itemId))
                  }
                />
              ) : effect ? (
                <p className="text-sm text-muted-foreground">Revisando refacciones…</p>
              ) : null}
              <Field
                id="status-reason"
                label={reasonRequired ? 'Motivo' : 'Nota (opcional)'}
                error={errors.reason?.message}
              >
                <Textarea
                  id="status-reason"
                  rows={3}
                  autoFocus={reasonRequired}
                  aria-invalid={!!errors.reason}
                  placeholder={
                    change.kind === 'cancel'
                      ? 'Ej. El cliente no aceptó la cotización'
                      : change.kind === 'reopen'
                        ? 'Ej. Se marcó por error'
                        : undefined
                  }
                  {...register('reason')}
                />
              </Field>
            </form>
            <DialogFooter>
              <Button variant="outline" type="button" onClick={onClose}>
                Volver
              </Button>
              <Button
                type="submit"
                form="status-form"
                variant={destructive ? 'destructive' : credit && onCollect ? 'outline' : 'default'}
                disabled={isSubmitting || !!blocker}
              >
                {isSubmitting ? 'Guardando…' : destructive ? 'Sí, cancelar orden' : credit ? 'Entregar a crédito' : 'Confirmar'}
              </Button>
              {credit && onCollect ? (
                <Button type="button" onClick={onCollect}>
                  Cobrar {formatMoney(order.balance)}
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

const quantityText = (l: Pick<OrderStockLine, 'unit'>, q: string | number) =>
  formatPartQuantity(String(q), l.unit)

/**
 * Qué pasa con las refacciones del almacén: las que salen al terminar (con la
 * existencia que quedará), las que regresan a en proceso, o, al cancelar una
 * terminada, la lista para marcar cuáles regresan físicamente.
 */
function StockChanges({
  effect,
  lines,
  selected,
  onToggle,
}: {
  effect: 'issue' | 'return' | 'ask'
  lines: OrderStockLine[]
  selected: string[]
  onToggle: (itemId: string, on: boolean) => void
}) {
  if (effect === 'issue') {
    const pending = lines
      .map((l) => ({ ...l, n: Number(l.quantity) - Number(l.issued) }))
      .filter((l) => l.n > 0)
    if (pending.length === 0) return null
    // La misma refacción puede venir en varias partidas: la existencia se va descontando.
    const left = new Map<string, number>()
    const after = new Map(
      pending.map((l) => {
        const n = (left.get(l.partId) ?? Number(l.stock)) - l.n
        left.set(l.partId, n)
        return [l.itemId, { before: n + l.n, after: n }]
      }),
    )
    const negative = [...left.values()].some((n) => n < 0)
    return (
      <section className="grid gap-2 rounded-md border p-3 text-sm" aria-label="Salen del almacén">
        <h3 className="flex items-center gap-2 font-medium">
          <PackageMinus className="size-4" aria-hidden /> Salen del almacén
        </h3>
        <ul className="grid gap-1">
          {pending.map((l) => {
            const s = after.get(l.itemId)!
            return (
              <li key={l.itemId} className="flex justify-between gap-4">
                <span>
                  {l.description} <span className="text-muted-foreground">× {quantityText(l, l.n)}</span>
                </span>
                <span className={`shrink-0 tabular-nums ${s.after < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                  Existencia {formatQuantity(String(s.before))} → {formatQuantity(String(s.after))}
                </span>
              </li>
            )
          })}
        </ul>
        {negative ? (
          <p className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            Según el sistema no hay suficientes piezas. Falta registrar la compra o corregir la existencia.
          </p>
        ) : null}
      </section>
    )
  }

  const out = lines.filter((l) => Number(l.issued) > 0)
  if (out.length === 0) return null
  if (effect === 'return') {
    return (
      <section className="grid gap-2 rounded-md border p-3 text-sm" aria-label="Regresan al almacén">
        <h3 className="flex items-center gap-2 font-medium">
          <PackagePlus className="size-4" aria-hidden /> Regresan al almacén
        </h3>
        <ul className="grid gap-1">
          {out.map((l) => (
            <li key={l.itemId}>
              {l.description} <span className="text-muted-foreground">× {quantityText(l, l.issued)}</span>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">Se descontarán de nuevo cuando la orden se termine.</p>
      </section>
    )
  }

  return (
    <fieldset className="grid gap-2 rounded-md border p-3 text-sm">
      <legend className="px-1 font-medium">¿Qué piezas regresan al almacén?</legend>
      <p className="text-muted-foreground">
        Marca solo las que vas a guardar otra vez. Las que ya quedaron puestas en el vehículo déjalas sin marcar.
      </p>
      {out.map((l) => (
        <label key={l.itemId} className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={selected.includes(l.itemId)}
            onChange={(e) => onToggle(l.itemId, e.target.checked)}
          />
          {l.description} <span className="text-muted-foreground">× {quantityText(l, l.issued)}</span>
        </label>
      ))}
    </fieldset>
  )
}

import { zodResolver } from '@hookform/resolvers/zod'
import {
  type DismissDraftInput,
  dismissDraftSchema,
  formatMoney,
  formatOrderNumber,
  formatQuantity,
  ITEM_KIND_LABELS,
  type ItemDraft,
  type OrderDetail,
  vehicleLabel,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { readApiError } from '@/lib/api'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { draftOrdersQueryOptions, itemDraftsQueryOptions, useDismissDraft, useRemoveOrderDraft, useSaveOrderItem } from './api'
import { waitingText } from './format'
import { ItemForm } from './item-form'
import { showServerErrors } from './server-errors'
import { type DraftSuggestion, useDraftSuggestions } from './use-draft-suggestions'

/** Arriba de la cotización: lo que pidió el mecánico o trae un paquete, para cambiarlo por el producto real. */
export function ItemDrafts({ order }: { order: OrderDetail }) {
  const { data, isError } = useQuery(itemDraftsQueryOptions(order.id))
  const [open, setOpen] = useState<{ id: string; mode: 'pick' | 'dismiss' } | null>(null)
  const pending = (data ?? []).filter((d) => d.dismissReason === null)
  const suggestions = useDraftSuggestions(order, pending)
  const save = useSaveOrderItem(order.id)
  const remove = useRemoveOrderDraft(order.id)
  const [adding, setAdding] = useState(false)
  if (isError) return <p className="text-destructive">No se pudo cargar lo que falta elegir.</p>
  if (pending.length === 0) return null
  const authorized = !!order.quoteSentAt || order.status === 'approved' || order.status === 'in_progress'

  const suggested = pending.filter((d) => suggestions.has(d.id))

  /** Uno por uno: si alguno falla, los anteriores ya quedaron en la cotización. */
  async function addSuggested(drafts: ItemDraft[]) {
    setAdding(true)
    try {
      for (const d of drafts) await save.mutateAsync({ draftId: d.id, data: suggestions.get(d.id)!.data })
      toast.success(drafts.length === 1 ? 'Agregado a la cotización' : `${drafts.length} agregados a la cotización`)
    } catch (err) {
      toast.error(readApiError(err).message)
    } finally {
      setAdding(false)
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
          <h2 className="font-semibold">
            Falta elegir <span className="font-normal text-muted-foreground">({pending.length})</span>
          </h2>
          <p className="text-sm text-muted-foreground">Elige qué producto se le va a poner.</p>
          {authorized ? (
            <p className="mt-1 text-sm text-warning">
              El cliente ya {order.quoteSentAt ? 'recibió' : 'autorizó'} la cotización: confirma con él antes de agregar algo más.
            </p>
          ) : null}
          </div>
          {suggested.length > 1 ? (
            <Button size="sm" disabled={adding} onClick={() => void addSuggested(suggested)}>
              {adding ? 'Agregando…' : `Agregar los ${suggested.length} sugeridos`}
            </Button>
          ) : null}
        </div>
        <ul className="grid divide-y rounded-md border">
          {pending.map((d) => (
            <li key={d.id} className="grid gap-3 p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 wrap-anywhere">
                  <span className="font-medium">{d.description}</span>{' '}
                  <span className="text-muted-foreground tabular-nums">× {formatQuantity(d.quantity)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {ITEM_KIND_LABELS[d.kind]}, {d.packageName ?? d.author.name}
                  </span>
                  <Suggestion suggestion={suggestions.get(d.id)} />
                </p>
                {open?.id !== d.id ? (
                  <div className="flex flex-wrap gap-2">
                    {suggestions.has(d.id) ? (
                      <Button size="sm" disabled={adding} onClick={() => void addSuggested([d])}>
                        Agregar
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant={suggestions.has(d.id) ? 'outline' : 'default'}
                      disabled={adding}
                      onClick={() => setOpen({ id: d.id, mode: 'pick' })}
                    >
                      {suggestions.has(d.id) ? 'Elegir otro' : d.kind === 'part' ? 'Elegir producto' : 'Poner precio'}
                    </Button>
                    {d.packageName ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={adding || remove.isPending}
                        onClick={() => remove.mutate(d.id, { onError: (err) => toast.error(readApiError(err).message) })}
                      >
                        Quitar
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled={adding} onClick={() => setOpen({ id: d.id, mode: 'dismiss' })}>
                        No agregar
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>
              {open?.id === d.id && open.mode === 'pick' ? (
                <ItemForm orderId={order.id} customerId={order.customerId} vehicleId={order.vehicleId} draft={d} onDone={() => setOpen(null)} />
              ) : null}
              {open?.id === d.id && open.mode === 'dismiss' ? (
                <DismissForm orderId={order.id} draft={d} onDone={() => setOpen(null)} />
              ) : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

/** "Sugerido: Filtro de aceite Gonher GP-153, $112.00, existencia 6" */
function Suggestion({ suggestion }: { suggestion?: DraftSuggestion }) {
  if (!suggestion) return null
  const { data, stock } = suggestion
  return (
    <span className="mt-1 block text-sm">
      Sugerido: <span className="font-medium">{data.description}</span>, <span className="tabular-nums">{formatMoney(data.unitPrice)}</span>
      {data.laborMode === 'hourly' ? ` × ${formatQuantity(data.quantity)} h` : ''}
      {stock !== null ? (
        <span className={Number(stock) < Number(data.quantity) ? 'text-destructive' : 'text-muted-foreground'}>, existencia {formatQuantity(stock)}</span>
      ) : null}
    </span>
  )
}

function DismissForm({ orderId, draft, onDone }: { orderId: string; draft: ItemDraft; onDone: () => void }) {
  const dismiss = useDismissDraft(orderId)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<DismissDraftInput>({ resolver: zodResolver(dismissDraftSchema), defaultValues: { reason: '' } })
  const onSubmit = handleSubmit(async ({ reason }) => {
    try {
      await dismiss.mutateAsync({ draftId: draft.id, reason })
      toast.success('El mecánico verá el motivo')
      onDone()
    } catch (err) {
      showServerErrors(err, setError)
    }
  })
  return (
    <form onSubmit={onSubmit} className="grid gap-3" noValidate>
      <Field id="dismiss-reason" label="Por qué no se agrega (lo ve el mecánico)" error={errors.reason?.message}>
        <Input id="dismiss-reason" autoFocus autoComplete="off" placeholder="Ej. El cliente no lo autorizó" {...register('reason')} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isSubmitting}>
          {isSubmitting ? 'Guardando…' : 'No agregar'}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Volver
        </Button>
      </div>
    </form>
  )
}

/** En Inicio: lo que el mecánico pidió después de enviada o autorizada la cotización. */
export function DraftOrders() {
  const { data } = useQuery(draftOrdersQueryOptions)
  if (!data?.length) return null
  return (
    <section aria-label="El mecánico pidió algo más" className="grid gap-3">
      <h2 className="font-semibold">
        El mecánico pidió algo más <span className="font-normal text-muted-foreground">({data.length})</span>
      </h2>
      <ul className="grid divide-y rounded-lg border bg-background">
        {data.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="grid min-w-0 gap-1">
              <p>
                <span className="font-medium">{vehicleLabel(o.vehicle)}</span>{' '}
                <span className="font-mono text-sm text-muted-foreground">
                  {formatOrderNumber(o.number)} {o.vehicle.plates}
                </span>
              </p>
              <p className="text-sm wrap-anywhere">{o.drafts.map((d) => `${d.description} × ${formatQuantity(d.quantity)}`).join(', ')}</p>
              <p className="text-sm text-muted-foreground">
                {o.drafts[0]!.author.name}, hace {waitingText(o.drafts[0]!.createdAt)}
              </p>
            </div>
            <Button size="sm" asChild>
              <Link to="/orders/$orderId" params={{ orderId: o.id }}>
                Atender
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

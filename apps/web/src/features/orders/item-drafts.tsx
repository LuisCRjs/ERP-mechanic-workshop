import { zodResolver } from '@hookform/resolvers/zod'
import {
  type DismissDraftInput,
  dismissDraftSchema,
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
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { draftOrdersQueryOptions, itemDraftsQueryOptions, useDismissDraft } from './api'
import { waitingText } from './format'
import { ItemForm } from './item-form'
import { showServerErrors } from './server-errors'

/** Arriba de la cotización: lo que pidió el mecánico en genérico, para cambiarlo por el producto real. */
export function ItemDrafts({ order }: { order: OrderDetail }) {
  const { data, isError } = useQuery(itemDraftsQueryOptions(order.id))
  const [open, setOpen] = useState<{ id: string; mode: 'pick' | 'dismiss' } | null>(null)
  if (isError) return <p className="text-destructive">No se pudo cargar lo que pidió el mecánico.</p>
  const pending = (data ?? []).filter((d) => d.dismissReason === null)
  if (pending.length === 0) return null
  const authorized = !!order.quoteSentAt || order.status === 'approved' || order.status === 'in_progress'

  return (
    <Card>
      <CardContent className="grid gap-4">
        <div>
          <h2 className="font-semibold">
            Pedido por el mecánico <span className="font-normal text-muted-foreground">({pending.length})</span>
          </h2>
          <p className="text-sm text-muted-foreground">Elige qué producto se le va a poner.</p>
          {authorized ? (
            <p className="mt-1 text-sm text-warning">
              El cliente ya {order.quoteSentAt ? 'recibió' : 'autorizó'} la cotización: confirma con él antes de agregar algo más.
            </p>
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
                    {ITEM_KIND_LABELS[d.kind]}, {d.author.name}
                  </span>
                </p>
                {open?.id !== d.id ? (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setOpen({ id: d.id, mode: 'pick' })}>
                      {d.kind === 'part' ? 'Elegir producto' : 'Poner precio'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setOpen({ id: d.id, mode: 'dismiss' })}>
                      No agregar
                    </Button>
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

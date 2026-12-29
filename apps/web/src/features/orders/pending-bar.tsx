import { type OrderDetail, pendingKind } from '@erp/shared'
import type { ReactNode } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { TakeButton } from './take-button'

/** Arriba de la cotización: qué pidió el cliente, qué encontró el mecánico y quién la está atendiendo. */
export function PendingBar({ order }: { order: OrderDetail }) {
  const pending = pendingKind(order)
  return (
    <Card className="py-5">
      <CardContent className="max-sm:px-4 flex flex-wrap items-start justify-between gap-4">
        <dl className="grid min-w-0 flex-1 basis-72 gap-3">
          <Row label="Motivo">{order.reason ?? <span className="text-muted-foreground">Sin motivo anotado.</span>}</Row>
          {order.diagnosis ? (
            <Row label={order.mechanic ? `Diagnóstico de ${order.mechanic.name}` : 'Diagnóstico o revisión'}>{order.diagnosis}</Row>
          ) : null}
        </dl>
        {/* Sin mecánico se resuelve arriba, en el encabezado de la orden. */}
        {pending && pending !== 'unassigned' ? <TakeButton order={order} /> : null}
      </CardContent>
    </Card>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line wrap-anywhere">{children}</dd>
    </div>
  )
}

import { BELONGING_LABELS, BELONGINGS, FUEL_LEVEL_LABELS, isQuoteEditable, isWorkEditable, type OrderDetail } from '@erp/shared'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Check, X } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { InvoicesSection } from '@/features/invoices/invoices-section'
import { PaymentsSection } from '@/features/payments/payments-section'
import { useAddOrderNote, useSetOrderDiagnosis } from './api'
import { ItemDrafts } from './item-drafts'
import { OrderHeader } from './order-header'
import { OrderHistory } from './order-history'
import { ORDER_TABS, type OrderTab } from './order-tabs'
import { PendingBar } from './pending-bar'
import { PendingParts } from './pending-parts'
import { QuoteSection } from './quote-section'
import { DiagnosisForm, NotesSection } from './work-sections'
import { OrderWorkPanel } from './work-tracking'

const dash = <span className="text-muted-foreground">—</span>

/** Gasolina, golpes y otros objetos en un grid de 3; abajo, los objetos de la lista fija. */
function ReceptionDetails({ order }: { order: OrderDetail }) {
  const fields: [string, React.ReactNode][] = [
    ['Gasolina', order.fuelLevel && FUEL_LEVEL_LABELS[order.fuelLevel]],
    ['Golpes y daños', order.damageNotes],
    ['Otros objetos', order.otherBelongings],
  ]
  return (
    <div className="grid gap-6">
      <dl className="grid gap-6 sm:grid-cols-3">
        {fields.map(([label, value]) => (
          <div key={label} className="grid min-w-0 content-start gap-1">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
            <dd className="text-sm whitespace-pre-line wrap-anywhere">{value || dash}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-2">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Objetos en el vehículo</h3>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3 lg:grid-cols-4" aria-label="Objetos en el vehículo">
          {BELONGINGS.map((b) => {
            const present = order.belongings.includes(b)
            return (
              <li key={b} className={`flex items-center gap-2 ${present ? '' : 'text-muted-foreground'}`}>
                {present ? <Check className="size-4 text-success" aria-label="Sí" /> : <X className="size-4" aria-label="No" />}
                {BELONGING_LABELS[b]}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/** Diagnóstico y avances: los escribe el mecánico y el mostrador también puede. */
function OrderWork({ order }: { order: OrderDetail }) {
  const setDiagnosis = useSetOrderDiagnosis(order.id)
  const addNote = useAddOrderNote(order.id)
  const editable = isWorkEditable(order.status)
  return (
    <div className="grid gap-6">
    <Card>
      <CardContent className="grid gap-8 max-sm:px-4 md:grid-cols-2">
        <DiagnosisForm diagnosis={order.diagnosis} editable={editable} onSave={setDiagnosis.mutateAsync} />
        <NotesSection notes={order.notes} editable={editable} onAdd={addNote.mutateAsync} />
      </CardContent>
    </Card>
    <OrderWorkPanel orderId={order.id} editable={editable} />
    <PendingParts orderId={order.id} />
    </div>
  )
}

const TAB_LABELS: Record<OrderTab, string> = {
  quote: 'Cotización',
  work: 'Trabajo',
  payments: 'Cobros',
  reception: 'Recepción',
  history: 'Historial',
}

/** Detalle de la orden de servicio: el encabezado siempre a la vista y lo demás en pestañas. */
export function OrderDetailPage({ order, tab, onTab }: { order: OrderDetail; tab: OrderTab; onTab: (tab: OrderTab) => void }) {
  return (
    // En celular, el siguiente paso queda fijo abajo: se le deja su espacio.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 max-sm:pb-32">
      <div>
        <Link to="/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline touch:min-h-11">
          <ArrowLeft className="size-4" aria-hidden /> Órdenes
        </Link>
      </div>
      <OrderHeader order={order} />

      {/* Se ve una sección a la vez para no alargar la pantalla. */}
      <Tabs value={tab} onValueChange={(v) => onTab(v as OrderTab)} className="grid-cols-[minmax(0,1fr)]">
        <TabsList aria-label="Secciones de la orden">
          {ORDER_TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {TAB_LABELS[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="quote" className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <PendingBar order={order} />
          {isQuoteEditable(order.status) ? <ItemDrafts order={order} /> : null}
          <QuoteSection order={order} editable={isQuoteEditable(order.status)} />
        </TabsContent>
        <TabsContent value="work">
          <OrderWork order={order} />
        </TabsContent>
        <TabsContent value="payments" className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <PaymentsSection order={order} />
          <InvoicesSection order={order} />
        </TabsContent>
        <TabsContent value="reception">
          <Card>
            <CardContent className="max-sm:px-4">
              <ReceptionDetails order={order} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <Card>
            <CardContent className="max-sm:px-4">
              <OrderHistory orderId={order.id} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

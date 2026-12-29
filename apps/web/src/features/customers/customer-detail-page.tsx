import { type Customer, formatPhone, ORDER_PAGE_SIZES, ORDERS_PER_PAGE, type Vehicle, can } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Pager } from '@/components/pager'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useCurrentUser } from '@/features/auth/session'
import { ordersQueryOptions } from '@/features/orders/api'
import { OrdersTable } from '@/features/orders/orders-table'
import { vehiclesQueryOptions } from '@/features/vehicles/api'
import { VehicleDialog } from '@/features/vehicles/vehicle-dialog'
import { VehiclesTable } from '@/features/vehicles/vehicles-table'
import { CustomerDialog } from './customer-dialog'

type DialogState =
  | { kind: 'customer' }
  | { kind: 'vehicle'; vehicle?: Vehicle }
  | null

/** Ficha del cliente: sus datos, sus vehículos y sus órdenes. */
export function CustomerDetailPage({ customer }: { customer: Customer }) {
  const me = useCurrentUser()
  const navigate = useNavigate()
  const vehicles = useQuery(vehiclesQueryOptions({ customerId: customer.id }))
  const showOrders = can(me.role, 'orders.use')
  const [ordersPage, setOrdersPage] = useState({ page: 1, perPage: ORDERS_PER_PAGE })
  const orders = useQuery({ ...ordersQueryOptions({ customerId: customer.id, ...ordersPage }), enabled: showOrders })
  const [dialog, setDialog] = useState<DialogState>(null)
  const editVehicles = can(me.role, 'vehicles.edit')

  const details: [string, React.ReactNode][] = [
    ['Teléfono', customer.phone ? <a href={`tel:${customer.phone}`} className="inline-flex items-center tabular-nums hover:underline touch:min-h-11">{formatPhone(customer.phone)}</a> : null],
    ['Correo', customer.email],
    ['RFC', customer.rfc && <span className="font-mono">{customer.rfc}</span>],
    ['Dirección', customer.address],
    ['Notas', customer.notes],
  ]
  const filled = details.filter(([, value]) => value)

  return (
    <div className="grid grid-cols-1 gap-6">
      <div>
        <Link to="/customers" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline touch:min-h-11">
          <ArrowLeft className="size-4" aria-hidden /> Clientes
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{customer.name}</h1>
        {can(me.role, 'customers.edit') ? (
          <Button variant="outline" onClick={() => setDialog({ kind: 'customer' })}>
            <Pencil aria-hidden /> Editar cliente
          </Button>
        ) : null}
      </div>

      {filled.length ? (
        <Card>
          <CardContent>
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
              {filled.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="whitespace-pre-line wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Vehículos</h2>
        {editVehicles ? (
          <Button onClick={() => setDialog({ kind: 'vehicle' })}>
            <Plus aria-hidden /> Agregar vehículo
          </Button>
        ) : null}
      </div>
      <VehiclesTable
        items={vehicles.data?.items}
        status={vehicles.status}
        empty="Este cliente todavía no tiene vehículos."
        onEdit={editVehicles ? (vehicle) => setDialog({ kind: 'vehicle', vehicle }) : undefined}
        onReceive={showOrders ? (vehicle) => navigate({ to: '/orders/new', search: { vehicleId: vehicle.id } }) : undefined}
      />

      {showOrders ? (
        <>
          <h2 className="text-lg font-semibold">Órdenes</h2>
          <OrdersTable
            items={orders.data?.items}
            status={orders.status}
            showCustomer={false}
            dimmed={orders.isPlaceholderData}
            emptyMessage="Este cliente todavía no tiene órdenes."
          />
          {orders.data ? (
            <Pager
              total={orders.data.total}
              page={orders.data.page}
              perPage={orders.data.perPage}
              noun={['orden', 'órdenes']}
              onPage={(page) => setOrdersPage((s) => ({ ...s, page }))}
              perPageOptions={ORDER_PAGE_SIZES}
              onPerPage={(perPage) => setOrdersPage({ page: 1, perPage })}
            />
          ) : null}
        </>
      ) : null}

      <CustomerDialog open={dialog?.kind === 'customer'} customer={customer} onClose={() => setDialog(null)} />
      <VehicleDialog
        open={dialog?.kind === 'vehicle'}
        vehicle={dialog?.kind === 'vehicle' ? dialog.vehicle : undefined}
        customer={customer}
        onClose={() => setDialog(null)}
      />
    </div>
  )
}

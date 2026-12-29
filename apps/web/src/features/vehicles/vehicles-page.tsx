import { type SearchVehiclesInput, type Vehicle, can } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { EmptyState } from '@/components/empty-state'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/features/auth/session'
import { vehiclesQueryOptions } from './api'
import { VehicleDialog } from './vehicle-dialog'
import { VehiclesTable } from './vehicles-table'

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit'; vehicle: Vehicle }
  | null

export function VehiclesPage({
  filters,
  onSearch,
}: {
  filters: SearchVehiclesInput
  onSearch: (b: SearchVehiclesInput) => void
}) {
  const me = useCurrentUser()
  const canEdit = can(me.role, 'vehicles.edit')
  const navigate = useNavigate()
  const { data, status, isPlaceholderData } = useQuery(vehiclesQueryOptions(filters))
  const [dialog, setDialog] = useState<DialogState>(null)
  const onText = useCallback((q: string | undefined) => onSearch({ q, page: undefined }), [onSearch])

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Vehículos</h1>
          <p className="text-muted-foreground">Busca por placas, VIN, marca, modelo, color o año.</p>
        </div>
        {canEdit ? (
          <Button className="max-sm:w-full" onClick={() => setDialog({ kind: 'create' })}>
            <Plus aria-hidden /> Nuevo vehículo
          </Button>
        ) : null}
      </div>

      <SearchBox label="Buscar vehículos" placeholder="Placas, VIN, marca…" value={filters.q} onSearch={onText} autoFocus />

      <VehiclesTable
        items={data?.items}
        status={status}
        dimmed={isPlaceholderData}
        showOwner
        empty={
          filters.q ? (
            <EmptyState
              title={`Nada coincide con “${filters.q}”`}
              action={
                <Button variant="outline" onClick={() => onSearch({})}>
                  Quitar búsqueda
                </Button>
              }
            >
              Prueba con las placas o con el modelo.
            </EmptyState>
          ) : (
            <EmptyState title="Todavía no hay vehículos">Agrega el primero o dalo de alta al recibirlo.</EmptyState>
          )
        }
        onEdit={canEdit ? (vehicle) => setDialog({ kind: 'edit', vehicle }) : undefined}
        onReceive={can(me.role, 'orders.use') ? (vehicle) => navigate({ to: '/orders/new', search: { vehicleId: vehicle.id } }) : undefined}
      />

      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['vehículo', 'vehículos']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}

      <VehicleDialog
        open={dialog !== null}
        vehicle={dialog?.kind === 'edit' ? dialog.vehicle : undefined}
        onClose={() => setDialog(null)}
      />
    </div>
  )
}

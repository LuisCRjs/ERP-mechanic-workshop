import type { SearchVehiclesInput, Vehicle } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useCurrentUser } from '@/features/auth/session'
import { canUseOrders } from '@/features/orders/permissions'
import { vehiclesQueryOptions } from './api'
import { canEditVehicles } from './permissions'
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
  const canEdit = canEditVehicles(me.role)
  const navigate = useNavigate()
  const { data, status, isPlaceholderData } = useQuery(vehiclesQueryOptions(filters))
  const [dialog, setDialog] = useState<DialogState>(null)

  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters.q, onSearch])

  const page = data?.page ?? 1
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Vehículos</h1>
          <p className="text-muted-foreground">Busca por placas, VIN, marca, modelo, color o año.</p>
        </div>
        {canEdit ? (
          <Button onClick={() => setDialog({ kind: 'create' })}>
            <Plus aria-hidden /> Nuevo vehículo
          </Button>
        ) : null}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="Buscar vehículos"
          placeholder="Buscar…"
          className="pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus
        />
      </div>

      <VehiclesTable
        items={data?.items}
        status={status}
        dimmed={isPlaceholderData}
        showOwner
        emptyMessage={filters.q ? `Ningún vehículo coincide con “${filters.q}”.` : 'Todavía no hay vehículos.'}
        onEdit={canEdit ? (vehicle) => setDialog({ kind: 'edit', vehicle }) : undefined}
        onReceive={canUseOrders(me.role) ? (vehicle) => navigate({ to: '/orders/new', search: { vehicleId: vehicle.id } }) : undefined}
      />

      {data && data.total > 0 ? (
        <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
          <span>
            {data.total === 1 ? '1 vehículo' : `${data.total} vehículos`}
            {totalPages > 1 ? ` · página ${page} de ${totalPages}` : null}
          </span>
          {totalPages > 1 ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => onSearch({ ...filters, page: page - 1 > 1 ? page - 1 : undefined })}
              >
                <ChevronLeft aria-hidden /> Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => onSearch({ ...filters, page: page + 1 })}
              >
                Siguiente <ChevronRight aria-hidden />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <VehicleDialog
        open={dialog !== null}
        vehicle={dialog?.kind === 'edit' ? dialog.vehicle : undefined}
        onClose={() => setDialog(null)}
      />
    </div>
  )
}

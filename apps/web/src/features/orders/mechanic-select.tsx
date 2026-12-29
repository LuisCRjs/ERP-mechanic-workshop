import type { Order } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { NativeSelect } from '@/components/native-select'
import { readApiError } from '@/lib/api'
import { mechanicsQueryOptions, useAssignMechanic } from './api'

/** Mecánico responsable de la orden: se asigna al elegirlo. */
export function MechanicSelect({ order, editable }: { order: Order; editable: boolean }) {
  const { data: mechanics = [] } = useQuery({ ...mechanicsQueryOptions, enabled: editable })
  const assign = useAssignMechanic(order.id)

  if (!editable) {
    return <p className="mt-2 text-sm">Mecánico: {order.mechanic?.name ?? 'sin asignar'}</p>
  }
  // Si el asignado ya no está activo, se sigue mostrando hasta que se cambie.
  const options =
    order.mechanic && !mechanics.some((m) => m.id === order.mechanic!.id) ? [order.mechanic, ...mechanics] : mechanics

  async function onChange(value: string) {
    try {
      const updated = await assign.mutateAsync(value || null)
      toast.success(updated.mechanic ? `Asignada a ${updated.mechanic.name}` : 'La orden quedó sin mecánico')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <div className="mt-2 flex items-center gap-2 text-sm">
      <label htmlFor={`mechanic-${order.id}`}>Mecánico</label>
      <NativeSelect
        id={`mechanic-${order.id}`}
        className="h-8 w-auto max-w-56 max-sm:h-11"
        value={order.mechanic?.id ?? ''}
        disabled={assign.isPending}
        onChange={(e) => void onChange(e.target.value)}
      >
        <option value="">Sin asignar</option>
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </NativeSelect>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { packagesQueryOptions } from '@/features/services/api'
import { packageItemsText } from '@/features/services/packages-page'
import { readApiError } from '@/lib/api'
import { useAddPackage } from './api'

/** Elegir un paquete de servicio: sus renglones quedan por confirmar arriba de la cotización. */
export function PackageDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const { data, isError } = useQuery(packagesQueryOptions)
  const add = useAddPackage(orderId)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Agregar paquete</DialogTitle>
          <DialogDescription>Elige el servicio que se le va a hacer.</DialogDescription>
        </DialogHeader>
        {isError ? (
          <p className="text-destructive">No se pudieron cargar los paquetes.</p>
        ) : !data ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : data.length === 0 ? (
          <div className="grid justify-items-start gap-3">
            <p className="text-muted-foreground">Todavía no hay paquetes.</p>
            <Button asChild>
              <Link to="/packages">Crear paquetes</Link>
            </Button>
          </div>
        ) : (
          <ul className="grid gap-2">
            {data.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={add.isPending}
                  className="grid w-full gap-1 rounded-md border p-3 text-left hover:bg-muted disabled:opacity-60"
                  onClick={() => add.mutate(p.id, { onSuccess: onClose, onError: (err) => toast.error(readApiError(err).message) })}
                >
                  <span className="font-medium wrap-anywhere">{p.name}</span>
                  <span className="text-sm wrap-anywhere text-muted-foreground">{packageItemsText(p)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

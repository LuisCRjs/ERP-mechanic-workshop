import { formatMoney, type PartRequest } from '@erp/shared'
import { useQueryClient } from '@tanstack/react-query'
import { PackagePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { readApiError } from '@/lib/api'
import { receiptQueryOptions, useApplyReceipt } from './api'
import { expectedText } from './expected-parts'
import { formatDay } from './receipts-page'

/*
 * Meter al almacén las piezas de una entrada guardada: lo usan la captura
 * (guardar y meter en un paso) y el detalle del borrador.
 */

export type StoreResult = { ok: true } | { ok: false; message: string }

/**
 * Mete las piezas al almacén. Si la respuesta falla se vuelve a leer la entrada:
 * pudo haberse aplicado aunque la respuesta no llegara. La API no la aplica dos veces.
 */
export function useStoreReceipt() {
  const apply = useApplyReceipt()
  const queryClient = useQueryClient()
  return async (receiptId: string): Promise<StoreResult> => {
    try {
      await apply.mutateAsync(receiptId)
      return { ok: true }
    } catch (err) {
      const now = await queryClient.fetchQuery({ ...receiptQueryOptions(receiptId), staleTime: 0, retry: false }).catch(() => null)
      return now?.status === 'applied' ? { ok: true } : { ok: false, message: readApiError(err).message }
    }
  }
}

/** Confirma antes de meter: después ya no se puede editar la entrada. */
export function StoreReceiptDialog({
  open,
  busy,
  count,
  supplierName,
  total,
  dueOn,
  expected,
  onClose,
  onConfirm,
}: {
  open: boolean
  busy: boolean
  /** Refacciones de la entrada. */
  count: number
  supplierName: string
  total: string
  /** A crédito, cuándo vence; de contado, null. */
  dueOn: string | null
  /** Piezas pedidas para alguna orden que vienen en esta entrada. */
  expected: PartRequest[]
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{count === 1 ? '¿Meter 1 refacción al almacén?' : `¿Meter ${count} refacciones al almacén?`}</DialogTitle>
          <DialogDescription>
            Se suman a la existencia y se actualizan su costo y sus precios. Después ya no podrás editar la entrada.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Proveedor</dt>
          <dd className="font-medium">{supplierName}</dd>
          <dt className="text-muted-foreground">{dueOn ? 'Por pagar' : 'De contado'}</dt>
          <dd className="font-medium tabular-nums">
            {formatMoney(total)}
            {dueOn ? `, vence el ${formatDay(dueOn)}` : null}
          </dd>
        </dl>
        {expected.length ? (
          <div className="grid gap-1 rounded-md border p-3 text-sm">
            <p className="font-medium">Trae piezas pedidas para estas órdenes:</p>
            <ul className="grid gap-1">
              {expected.map((r) => (
                <li key={r.id}>{expectedText(r)}</li>
              ))}
            </ul>
            <p className="text-muted-foreground">Se marcarán como recibidas. Si llegaron menos, el resto sigue por llegar.</p>
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Volver
          </Button>
          <Button type="button" disabled={busy} onClick={onConfirm}>
            <PackagePlus aria-hidden /> {busy ? 'Guardando…' : 'Meter al almacén'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

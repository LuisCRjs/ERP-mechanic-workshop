import { CANCEL_MOTIVE_LABELS, CANCEL_MOTIVES, type CancelMotive, type InvoiceStatus } from '@erp/shared'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { readApiError } from '@/lib/api'

const TEXT = {
  invoice: { cancel: 'Sí, cancelar factura', done: 'Factura cancelada' },
  complement: { cancel: 'Sí, cancelar complemento', done: 'Complemento cancelado' },
}

/** Cancelar ante el SAT una factura o un complemento de pago, con su motivo. */
export function CancelStampedDialog({
  kind,
  folio,
  onCancel,
  onClose,
}: {
  kind: keyof typeof TEXT
  /** Folio de lo que se cancela; null = cerrado. */
  folio: string | null
  onCancel: (motive: CancelMotive) => Promise<{ status: InvoiceStatus }>
  onClose: () => void
}) {
  const [motive, setMotive] = useState<CancelMotive | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    setMotive(null)
    setError(null)
    onClose()
  }

  async function submit() {
    if (!motive) return setError('Elige el motivo')
    setBusy(true)
    try {
      const { status } = await onCancel(motive)
      if (status === 'cancelled') toast.success(TEXT[kind].done)
      else toast.info('Falta que el cliente acepte la cancelación')
      close()
    } catch (err) {
      setError(readApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={folio !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar {folio}</DialogTitle>
          <DialogDescription>Se cancela ante el SAT y no se puede deshacer; después puedes hacer otro documento.</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium">¿Por qué?</legend>
          {CANCEL_MOTIVES.map((m) => (
            <label key={m} className="flex min-h-9 items-center gap-2 text-sm touch:min-h-11">
              <input
                type="radio"
                name="cancel-motive"
                checked={motive === m}
                onChange={() => {
                  setMotive(m)
                  setError(null)
                }}
              />
              {CANCEL_MOTIVE_LABELS[m]}
            </label>
          ))}
        </fieldset>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            Volver
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={submit}>
            {busy ? 'Cancelando…' : TEXT[kind].cancel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

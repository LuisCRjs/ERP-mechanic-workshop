import type { CreatePartFormValues, Part } from '@erp/shared'
import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useCloseGuard } from '@/components/unsaved-changes'
import { PartForm } from './part-form'

/** Alta de una refacción sin salir de lo que se está capturando. Pregunta antes de cerrarse con algo escrito. */
export function PartDialog({
  defaults,
  description,
  onSaved,
  onClose,
}: {
  /** Con qué empieza el alta; null = cerrada. */
  defaults: Partial<CreatePartFormValues> | null
  description: string
  onSaved: (p: Part) => void
  onClose: () => void
}) {
  const [dirty, setDirty] = useState(false)
  const { requestClose, leaveDialog } = useCloseGuard(dirty, () => {
    setDirty(false)
    onClose()
  })
  return (
    <Dialog open={defaults !== null} onOpenChange={(o) => !o && requestClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Nueva refacción</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {defaults ? <PartForm compact defaults={defaults} onDirtyChange={setDirty} onSaved={onSaved} onCancel={requestClose} /> : null}
        {leaveDialog}
      </DialogContent>
    </Dialog>
  )
}

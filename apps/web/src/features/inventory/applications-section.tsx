import { applicationLabel, type Part } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { MakeModelSelect, type PickedModel, YearSelect } from '@/features/vehicles/model-picker'
import { readApiError } from '@/lib/api'
import { applicationsQueryOptions, useAddApplication, useRemoveApplication } from './api'

/** "Le queda a": etiquetas de vehículos con alta por listas desplegables. */
export function ApplicationsSection({ part, canEdit }: { part: Part; canEdit: boolean }) {
  const { data = [] } = useQuery(applicationsQueryOptions(part.id))
  const remove = useRemoveApplication()
  const [adding, setAdding] = useState(false)

  return (
    <section className="grid gap-2">
      <h2 className="font-medium">Le queda a</h2>
      <div className="flex flex-wrap items-center gap-2">
        {data.length === 0 ? <span className="text-sm text-muted-foreground">Todavía no sabemos a qué vehículos le queda.</span> : null}
        {data.map((a) => (
          <span key={a.id} className="inline-flex items-center gap-1 rounded-full border bg-background py-1 pr-1 pl-3 text-sm">
            {applicationLabel(a)}
            {a.note ? <span className="text-muted-foreground">· {a.note}</span> : null}
            {canEdit ? (
              <button
                type="button"
                aria-label={`Quitar ${applicationLabel(a)}`}
                className="grid place-items-center rounded-full p-1 hover:bg-muted touch:size-11"
                onClick={() => remove.mutate({ partId: part.id, id: a.id }, { onError: (e) => toast.error(readApiError(e).message) })}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </span>
        ))}
        {canEdit ? (
          <Button size="sm" variant="outline" className="rounded-full" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Agregar vehículo
          </Button>
        ) : null}
      </div>
      {adding ? <AddVehicleDialog partId={part.id} partName={part.name} onClose={() => setAdding(false)} /> : null}
    </section>
  )
}

export function AddVehicleDialog({ partId, partName, onClose }: { partId: string; partName: string; onClose: () => void }) {
  const add = useAddApplication()
  const [model, setModel] = useState<PickedModel | null>(null)
  const [from, setFrom] = useState<number | null>(null)
  const [to, setTo] = useState<number | null>(null)
  const [note, setNote] = useState('')

  async function save() {
    if (!model) return
    if (from && to && from > to) return toast.error('El año final debe ser igual o posterior al inicial')
    try {
      await add.mutateAsync({ partId, data: { modelId: model.modelId, yearFrom: from, yearTo: to, note: note.trim() || null } })
      toast.success(`${partName}: le queda a ${model.makeName} ${model.modelName}`)
      onClose()
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿A qué vehículo le queda?</DialogTitle>
          <DialogDescription>{partName}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <MakeModelSelect idPrefix="add-app" onChange={setModel} />
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-sm">
              Desde el año
              <YearSelect label="Año desde" value={from} onChange={setFrom} />
            </label>
            <label className="grid gap-1 text-sm">
              Hasta el año
              <YearSelect label="Año hasta" value={to} onChange={setTo} />
            </label>
          </div>
          <Input aria-label="Nota" placeholder="Nota (opcional): motor 1.6, solo con A/C…" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!model || add.isPending} onClick={save}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

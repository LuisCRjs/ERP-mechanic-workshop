import { applicationLabel, type Part } from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { MakeInput, ModelInput } from '@/features/vehicles/make-model-inputs'
import { resolveVehicleModel } from '@/features/vehicles/api'
import { readApiError } from '@/lib/api'
import { applicationsQueryOptions, useSetApplications } from './api'

type Row = { make: string; model: string; yearFrom: string; yearTo: string; note: string }
const emptyRow: Row = { make: '', model: '', yearFrom: '', yearTo: '', note: '' }

/** Con qué vehículos es compatible la refacción (captura manual). */
export function ApplicationsSection({ part, canEdit }: { part: Part; canEdit: boolean }) {
  const { data = [], isPending } = useQuery(applicationsQueryOptions(part.id))
  const [editing, setEditing] = useState(false)

  return (
    <section className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-medium">Aplicaciones</h2>
          <p className="text-sm text-muted-foreground">Vehículos a los que le queda. Sus equivalentes también aparecen para esos vehículos.</p>
        </div>
        {canEdit ? (
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Editar aplicaciones
          </Button>
        ) : null}
      </div>
      {isPending ? null : data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin aplicaciones capturadas.</p>
      ) : (
        <ul className="flex flex-wrap gap-2 text-sm">
          {data.map((a) => (
            <li key={a.id} className="rounded-md border bg-background px-3 py-1">
              {applicationLabel(a)}
              {a.note ? <span className="text-muted-foreground"> · {a.note}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <ApplicationsDialog
          part={part}
          initial={data.map((a) => ({
            make: a.makeName,
            model: a.modelName,
            yearFrom: a.yearFrom ? String(a.yearFrom) : '',
            yearTo: a.yearTo ? String(a.yearTo) : '',
            note: a.note ?? '',
          }))}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </section>
  )
}

function ApplicationsDialog({ part, initial, onClose }: { part: Part; initial: Row[]; onClose: () => void }) {
  const save = useSetApplications(part.id)
  const [rows, setRows] = useState<Row[]>(initial.length ? initial : [emptyRow])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  async function submit() {
    const filled = rows.filter((r) => r.make.trim() || r.model.trim())
    const missing = Object.fromEntries(
      filled.flatMap((r, i) => (r.make.trim() && r.model.trim() ? [] : [[String(i), 'Escribe marca y modelo']])),
    )
    setErrors(missing)
    if (Object.keys(missing).length) return
    setSaving(true)
    try {
      // Cada marca/modelo se liga al catálogo (o se da de alta) antes de guardar.
      const models = await Promise.all(filled.map((r) => resolveVehicleModel(r.make.trim(), r.model.trim())))
      await save.mutateAsync({
        applications: filled.map((r, i) => ({
          modelId: models[i]!.id,
          yearFrom: r.yearFrom.trim() ? Number(r.yearFrom) : null,
          yearTo: r.yearTo.trim() ? Number(r.yearTo) : null,
          note: r.note.trim() || null,
        })),
      })
      toast.success('Aplicaciones guardadas')
      onClose()
    } catch (err) {
      const { message, fields } = readApiError(err)
      if (fields) {
        setErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k.split('.')[1] ?? k, v[0]!])))
      } else toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Aplicaciones de {part.name}</DialogTitle>
          <DialogDescription>Años vacíos = todos. Si la marca o el modelo no existen, se dan de alta.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <div className="grid grid-cols-[1fr_1fr_5rem_5rem_1fr_auto] gap-2 text-xs text-muted-foreground">
            <span>Marca</span>
            <span>Modelo</span>
            <span>Desde</span>
            <span>Hasta</span>
            <span>Nota</span>
            <span />
          </div>
          {rows.map((r, i) => (
            <div key={i} className="grid gap-1">
              <div className="grid grid-cols-[1fr_1fr_5rem_5rem_1fr_auto] gap-2">
                <MakeInput id={`app-make-${i}`} aria-label="Marca" value={r.make} onChange={(e) => set(i, { make: e.target.value })} />
                <ModelInput id={`app-model-${i}`} aria-label="Modelo" make={r.make} value={r.model} onChange={(e) => set(i, { model: e.target.value })} />
                <Input aria-label="Año desde" inputMode="numeric" value={r.yearFrom} onChange={(e) => set(i, { yearFrom: e.target.value })} />
                <Input aria-label="Año hasta" inputMode="numeric" value={r.yearTo} onChange={(e) => set(i, { yearTo: e.target.value })} />
                <Input aria-label="Nota" placeholder="Motor 1.6" value={r.note} onChange={(e) => set(i, { note: e.target.value })} />
                <Button type="button" variant="ghost" size="icon" aria-label="Quitar aplicación" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                  <X aria-hidden />
                </Button>
              </div>
              {errors[String(i)] ? <p className="text-sm text-destructive">{errors[String(i)]}</p> : null}
            </div>
          ))}
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, emptyRow])}>
              <Plus aria-hidden /> Agregar vehículo
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

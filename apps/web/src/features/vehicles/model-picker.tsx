import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { resolveVehicleModel, vehicleMakesQueryOptions, vehicleModelsQueryOptions } from './api'

const thisYear = new Date().getFullYear()
/** Años del más reciente al más antiguo. */
export const YEARS = Array.from({ length: thisYear + 2 - 1970 }, (_, i) => thisYear + 1 - i)

export type PickedModel = { modelId: string; makeName: string; modelName: string }

/**
 * Marca ▾ → Modelo ▾, con "+ Nueva…" en cada lista para dar de alta en el
 * momento. Avisa con `onChange` cuando hay modelo elegido.
 */
export function MakeModelSelect({ idPrefix, onChange }: { idPrefix: string; onChange: (m: PickedModel | null) => void }) {
  const { data: makes = [], refetch: refetchMakes } = useQuery(vehicleMakesQueryOptions)
  const [makeId, setMakeId] = useState('')
  const { data: models = [], refetch: refetchModels } = useQuery(vehicleModelsQueryOptions(makeId || undefined))
  const [modelId, setModelId] = useState('')
  const [newMake, setNewMake] = useState<string | null>(null)
  const [newModel, setNewModel] = useState<string | null>(null)
  const makeName = makes.find((m) => m.id === makeId)?.name ?? ''

  async function createModel(make: string, model: string) {
    const created = await resolveVehicleModel(make, model)
    await Promise.all([refetchMakes(), refetchModels()])
    setMakeId(created.makeId)
    setModelId(created.id)
    setNewMake(null)
    setNewModel(null)
    onChange({ modelId: created.id, makeName: created.makeName, modelName: created.name })
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {newMake !== null ? (
        <div className="grid gap-1 sm:col-span-2">
          <Input autoFocus aria-label="Marca nueva" placeholder="Marca nueva" value={newMake} onChange={(e) => setNewMake(e.target.value)} />
          <Input aria-label="Modelo nuevo" placeholder="Modelo" value={newModel ?? ''} onChange={(e) => setNewModel(e.target.value)} />
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={!newMake.trim() || !newModel?.trim()} onClick={() => createModel(newMake.trim(), newModel!.trim())}>
              Crear
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setNewMake(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <>
          <NativeSelect
            id={`${idPrefix}-make`}
            aria-label="Marca"
            value={makeId}
            onChange={(e) => {
              if (e.target.value === '__new') {
                setNewMake('')
                setNewModel('')
                return
              }
              setMakeId(e.target.value)
              setModelId('')
              onChange(null)
            }}
          >
            <option value="">Marca…</option>
            {makes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            <option value="__new">+ Nueva marca…</option>
          </NativeSelect>
          {newModel !== null && makeId ? (
            <div className="flex gap-1">
              <Input autoFocus aria-label="Modelo nuevo" placeholder="Modelo nuevo" value={newModel} onChange={(e) => setNewModel(e.target.value)} />
              <Button type="button" size="sm" disabled={!newModel.trim()} onClick={() => createModel(makeName, newModel.trim())}>
                Crear
              </Button>
            </div>
          ) : (
            <NativeSelect
              id={`${idPrefix}-model`}
              aria-label="Modelo"
              value={modelId}
              disabled={!makeId}
              onChange={(e) => {
                if (e.target.value === '__new') {
                  setNewModel('')
                  return
                }
                setModelId(e.target.value)
                const m = models.find((x) => x.id === e.target.value)
                onChange(m ? { modelId: m.id, makeName: m.makeName, modelName: m.name } : null)
              }}
            >
              <option value="">Modelo…</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value="__new">+ Nuevo modelo…</option>
            </NativeSelect>
          )}
        </>
      )}
    </div>
  )
}

/** Lista de años con opción vacía ("Todos"/"—"). */
export function YearSelect({
  label,
  value,
  onChange,
  emptyLabel = 'Todos',
}: {
  label: string
  value: number | null
  onChange: (y: number | null) => void
  emptyLabel?: string
}) {
  return (
    <NativeSelect aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{emptyLabel}</option>
      {YEARS.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </NativeSelect>
  )
}

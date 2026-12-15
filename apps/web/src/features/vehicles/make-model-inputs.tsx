import { useQuery } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { Input } from '@/components/ui/input'
import { vehicleMakesQueryOptions, vehicleModelsQueryOptions } from './api'

/** Marca con sugerencias del catálogo; si no existe se escribe y se da de alta al guardar. */
export function MakeInput({ id, ...props }: ComponentProps<typeof Input> & { id: string }) {
  const { data = [] } = useQuery(vehicleMakesQueryOptions)
  return (
    <>
      <Input id={id} list={`${id}-options`} autoComplete="off" {...props} />
      <datalist id={`${id}-options`}>
        {data.map((m) => (
          <option key={m.id} value={m.name} />
        ))}
      </datalist>
    </>
  )
}

/** Modelo con sugerencias de los modelos de la marca escrita. */
export function ModelInput({ id, make, ...props }: ComponentProps<typeof Input> & { id: string; make: string }) {
  const { data: makes = [] } = useQuery(vehicleMakesQueryOptions)
  const makeId = makes.find((m) => m.name.toLowerCase() === make.trim().toLowerCase())?.id
  const { data = [] } = useQuery(vehicleModelsQueryOptions(makeId))
  return (
    <>
      <Input id={id} list={`${id}-options`} autoComplete="off" {...props} />
      <datalist id={`${id}-options`}>
        {data.map((m) => (
          <option key={m.id} value={m.name} />
        ))}
      </datalist>
    </>
  )
}

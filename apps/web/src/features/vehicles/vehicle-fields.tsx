import { useFormContext } from 'react-hook-form'
import { Field } from '@/components/field'
import { formPath } from '@/components/form-path'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { MakeInput, ModelInput } from './make-model-inputs'

/**
 * Datos del vehículo (sin el dueño). Usar dentro de un `FormProvider`;
 * `prefix` si van anidados ("vehicle.data.").
 */
export function VehicleFields({ prefix = '', autoFocus }: { prefix?: string; autoFocus?: boolean }) {
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext()
  const p = formPath(prefix, errors)
  const input = (field: string) => ({ id: p.id(field), 'aria-invalid': !!p.error(field), ...register(p.name(field)) })

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id={p.id('make')} label="Marca" error={p.error('make')}>
        <MakeInput autoFocus={autoFocus} placeholder="Nissan" {...input('make')} />
      </Field>
      <Field id={p.id('model')} label="Modelo" error={p.error('model')}>
        <ModelInput make={String(watch(p.name('make')) ?? '')} placeholder="Versa" {...input('model')} />
      </Field>
      <Field id={p.id('year')} label="Año (opcional)" error={p.error('year')}>
        <Input inputMode="numeric" autoComplete="off" {...input('year')} />
      </Field>
      <Field id={p.id('plates')} label="Placas (opcional)" error={p.error('plates')}>
        <Input autoComplete="off" className="uppercase" {...input('plates')} />
      </Field>
      <Field id={p.id('unitNumber')} label="No. económico (opcional)" error={p.error('unitNumber')}>
        <Input autoComplete="off" className="uppercase" {...input('unitNumber')} />
      </Field>
      <Field id={p.id('color')} label="Color (opcional)" error={p.error('color')}>
        <Input autoComplete="off" {...input('color')} />
      </Field>
      <Field id={p.id('engine')} label="Motor / versión (opcional)" error={p.error('engine')}>
        <Input autoComplete="off" placeholder="1.6L Advance" {...input('engine')} />
      </Field>
      <div className="sm:col-span-2">
        <Field id={p.id('vin')} label="VIN / número de serie (opcional)" error={p.error('vin')}>
          <Input autoComplete="off" className="font-mono uppercase" {...input('vin')} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field id={p.id('notes')} label="Notas (opcional)" error={p.error('notes')}>
          <Textarea rows={3} {...input('notes')} />
        </Field>
      </div>
    </div>
  )
}

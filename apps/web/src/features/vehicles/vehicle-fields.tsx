import type { ReactNode } from 'react'
import { useFormContext } from 'react-hook-form'
import { Field } from '@/components/field'
import { formPath } from '@/components/form-path'
import { MoreFields } from '@/components/form-page'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { MakeInput, ModelInput } from './make-model-inputs'

const MORE = ['unitNumber', 'color', 'engine', 'vin', 'notes']

/**
 * Datos del vehículo (sin el dueño). Usar dentro de un `FormProvider`;
 * `prefix` si van anidados ("vehicle.data."). Con `brief`, lo que casi no se
 * llena al recibirlo va en "Más datos del vehículo".
 */
export function VehicleFields({ prefix = '', autoFocus, brief }: { prefix?: string; autoFocus?: boolean; brief?: boolean }) {
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext()
  const p = formPath(prefix, errors)
  const input = (field: string) => ({ id: p.id(field), 'aria-invalid': !!p.error(field), ...register(p.name(field)) })
  const more = (children: ReactNode) =>
    brief ? (
      <MoreFields
        title="Más datos del vehículo"
        summary="Color, motor, serie, número económico y notas"
        errors={MORE.filter((f) => p.error(f)).length}
        inset={false}
      >
        <div className="grid gap-4 pb-4 sm:grid-cols-2">{children}</div>
      </MoreFields>
    ) : (
      children
    )

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid grid-cols-2 gap-4 sm:col-span-2">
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
      </div>
      <div className={brief ? 'border-t sm:col-span-2' : 'contents'}>
        {more(
          <>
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
          </>,
        )}
      </div>
    </div>
  )
}

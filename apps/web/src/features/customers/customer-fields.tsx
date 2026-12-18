import { useQuery } from '@tanstack/react-query'
import { useFormContext } from 'react-hook-form'
import { Field } from '@/components/field'
import { formPath } from '@/components/form-path'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/native-select'
import { Textarea } from '@/components/ui/textarea'
import { priceListsQueryOptions } from '@/features/inventory/api'

/** Campos del cliente. Usar dentro de un `FormProvider`; `prefix` si van anidados ("owner.data."). */
export function CustomerFields({ prefix = '', autoFocus }: { prefix?: string; autoFocus?: boolean }) {
  const {
    register,
    formState: { errors },
  } = useFormContext()
  const p = formPath(prefix, errors)
  const { data: lists = [] } = useQuery(priceListsQueryOptions)
  const input = (field: string) => ({ id: p.id(field), 'aria-invalid': !!p.error(field), ...register(p.name(field)) })

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field id={p.id('name')} label="Nombre o razón social" error={p.error('name')}>
          <Input autoFocus={autoFocus} autoComplete="off" {...input('name')} />
        </Field>
      </div>
      <Field id={p.id('phone')} label="Teléfono" error={p.error('phone')}>
        <Input type="tel" inputMode="tel" autoComplete="off" placeholder="961 123 4567" {...input('phone')} />
      </Field>
      <Field id={p.id('email')} label="Correo (opcional)" error={p.error('email')}>
        <Input type="email" autoComplete="off" {...input('email')} />
      </Field>
      <Field id={p.id('rfc')} label="RFC (opcional)" error={p.error('rfc')}>
        <Input autoComplete="off" className="uppercase" {...input('rfc')} />
      </Field>
      <Field id={p.id('address')} label="Dirección (opcional)" error={p.error('address')}>
        <Input autoComplete="off" {...input('address')} />
      </Field>
      {lists.length > 1 ? (
        <Field id={p.id('priceListId')} label="Lista de precios" error={p.error('priceListId')}>
          <NativeSelect id={p.id('priceListId')} {...register(p.name('priceListId'), { setValueAs: (v: string | null) => (v ? v : null) })}>
            <option value="">Por defecto ({lists.find((l) => l.isDefault)?.name ?? '—'})</option>
            {lists
              .filter((l) => l.active && !l.isDefault)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </NativeSelect>
        </Field>
      ) : null}
      <div className="sm:col-span-2">
        <Field id={p.id('notes')} label="Notas (opcional)" error={p.error('notes')}>
          <Textarea rows={3} {...input('notes')} />
        </Field>
      </div>
    </div>
  )
}

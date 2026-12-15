import { useFormContext } from 'react-hook-form'
import { Field } from '@/components/field'
import { formPath } from '@/components/form-path'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

/** Campos del cliente. Usar dentro de un `FormProvider`; `prefix` si van anidados ("owner.data."). */
export function CustomerFields({ prefix = '', autoFocus }: { prefix?: string; autoFocus?: boolean }) {
  const {
    register,
    formState: { errors },
  } = useFormContext()
  const p = formPath(prefix, errors)
  const input = (field: string) => ({ id: p.id(field), 'aria-invalid': !!p.error(field), ...register(p.name(field)) })

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field id={p.id('name')} label="Nombre o razón social" error={p.error('name')}>
          <Input autoFocus={autoFocus} autoComplete="off" {...input('name')} />
        </Field>
      </div>
      <Field id={p.id('phone')} label="Teléfono" error={p.error('phone')}>
        <Input type="tel" inputMode="tel" autoComplete="off" placeholder="55 1234 5678" {...input('phone')} />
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
      <div className="sm:col-span-2">
        <Field id={p.id('notes')} label="Notas (opcional)" error={p.error('notes')}>
          <Textarea rows={3} {...input('notes')} />
        </Field>
      </div>
    </div>
  )
}

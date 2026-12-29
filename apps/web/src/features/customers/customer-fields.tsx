import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useFormContext } from 'react-hook-form'
import { Field } from '@/components/field'
import { formPath } from '@/components/form-path'
import { MoreFields } from '@/components/form-page'
import { Input } from '@/components/ui/input'
import { CfdiUseOptions, TaxRegimeOptions } from '@/components/tax-options'
import { NativeSelect } from '@/components/native-select'
import { Textarea } from '@/components/ui/textarea'
import { priceListsQueryOptions } from '@/features/inventory/api'

/** Lo que pide el SAT además del RFC. */
const TAX = ['legalName', 'taxRegime', 'postalCode', 'cfdiUse']
const MORE = ['email', 'rfc', 'address', 'priceListId', 'notes', ...TAX]

/**
 * Campos del cliente. Usar dentro de un `FormProvider`; `prefix` si van anidados
 * ("owner.data."). Con `brief`, solo nombre y teléfono quedan a la vista.
 */
export function CustomerFields({ prefix = '', autoFocus, brief }: { prefix?: string; autoFocus?: boolean; brief?: boolean }) {
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext()
  const p = formPath(prefix, errors)
  const { data: lists = [] } = useQuery(priceListsQueryOptions)
  const input = (field: string) => ({ id: p.id(field), 'aria-invalid': !!p.error(field), ...register(p.name(field)) })

  const more = (children: ReactNode) =>
    brief ? (
      <div className="border-t sm:col-span-2">
        <MoreFields
          title="Más datos del cliente"
          summary="Correo, RFC, datos para facturar, dirección y notas"
          errors={MORE.filter((f) => p.error(f)).length}
          inset={false}
        >
          <div className="grid gap-4 pb-4 sm:grid-cols-2">{children}</div>
        </MoreFields>
      </div>
    ) : (
      children
    )

  const taxFields = (
    <>
      <div className="sm:col-span-2">
        <Field id={p.id('legalName')} label="Nombre en su constancia fiscal (opcional)" error={p.error('legalName')}>
          <Input autoComplete="off" className="uppercase" {...input('legalName')} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field id={p.id('taxRegime')} label="Régimen fiscal (opcional)" error={p.error('taxRegime')}>
          <NativeSelect {...input('taxRegime')}>
            <option value="">Sin elegir</option>
            <TaxRegimeOptions rfc={watch(p.name('rfc'))} value={watch(p.name('taxRegime'))} />
          </NativeSelect>
        </Field>
      </div>
      <Field id={p.id('postalCode')} label="Código postal fiscal (opcional)" error={p.error('postalCode')}>
        <Input inputMode="numeric" autoComplete="off" maxLength={5} {...input('postalCode')} />
      </Field>
      <Field id={p.id('cfdiUse')} label="Para qué usa la factura (opcional)" error={p.error('cfdiUse')}>
        <NativeSelect {...input('cfdiUse')}>
          <option value="">Sin elegir</option>
          <CfdiUseOptions regime={watch(p.name('taxRegime'))} value={watch(p.name('cfdiUse'))} />
        </NativeSelect>
      </Field>
    </>
  )

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className={brief ? undefined : 'sm:col-span-2'}>
        <Field id={p.id('name')} label="Nombre o razón social" error={p.error('name')}>
          <Input autoFocus={autoFocus} autoComplete="off" {...input('name')} />
        </Field>
      </div>
      <Field id={p.id('phone')} label="Teléfono" error={p.error('phone')}>
        <Input type="tel" inputMode="tel" autoComplete="off" placeholder="961 123 4567" {...input('phone')} />
      </Field>
      {more(
        <>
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
                <option value="">La de siempre ({lists.find((l) => l.isDefault)?.name ?? '—'})</option>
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
          {brief ? (
            taxFields
          ) : (
            <div className="border-t sm:col-span-2">
              <MoreFields title="Datos para facturarle" summary="Como en su constancia fiscal" errors={TAX.filter((f) => p.error(f)).length} inset={false}>
                <div className="grid gap-4 pb-1 sm:grid-cols-2">{taxFields}</div>
              </MoreFields>
            </div>
          )}
        </>,
      )}
    </div>
  )
}

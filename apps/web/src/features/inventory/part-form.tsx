import {
  type CreatePartFormValues,
  type CreatePartInput,
  createPartSchema,
  costSchema,
  formatMoney,
  marginSchema,
  type Part,
  type PartSummary,
  PART_ORIGIN_LABELS,
  PART_ORIGINS,
  PART_REFERENCE_KIND_LABELS,
  PART_REFERENCE_KINDS,
  PART_UNIT_LABELS,
  PART_UNITS,
  type PriceList,
  priceFromCost,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { FormProvider, useFieldArray, useForm, useFormContext } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { showServerErrors } from '@/features/orders/server-errors'
import { readApiError } from '@/lib/api'
import {
  brandsQueryOptions,
  categoriesQueryOptions,
  fetchEquivalents,
  priceListsQueryOptions,
  useUnlinkEquivalent,
  useSaveBrand,
  useSaveCategory,
  useSavePart,
} from './api'

const blank = (lists: PriceList[]): CreatePartFormValues => ({
  code: '',
  name: '',
  brandId: null,
  partNumber: '',
  barcode: '',
  origin: null,
  categoryId: null,
  unit: 'piece',
  shelfLocation: '',
  minStock: '',
  satProductKey: '',
  satUnitKey: '',
  lastCost: '',
  active: true,
  notes: '',
  references: [],
  prices: lists.map((l) => ({ priceListId: l.id, marginPercent: l.defaultMarginPercent, price: null })),
  initialStock: '',
})

function toFormValues(p: Part, lists: PriceList[]): CreatePartFormValues {
  return {
    code: p.code,
    name: p.name,
    brandId: p.brand?.id ?? null,
    partNumber: p.partNumber ?? '',
    barcode: p.barcode ?? '',
    origin: p.origin,
    categoryId: p.category?.id ?? null,
    unit: p.unit,
    shelfLocation: p.shelfLocation ?? '',
    minStock: p.minStock ?? '',
    satProductKey: p.satProductKey ?? '',
    satUnitKey: p.satUnitKey ?? '',
    lastCost: p.lastCost ?? '0',
    active: p.active,
    notes: p.notes ?? '',
    references: p.references.map((r) => ({ kind: r.kind, brandName: r.brandName ?? '', number: r.number })),
    prices: lists.map((l) => {
      const current = p.prices.find((x) => x.priceListId === l.id)
      return current
        ? { priceListId: l.id, marginPercent: current.marginPercent, price: current.marginPercent === null ? current.price : null }
        : { priceListId: l.id, marginPercent: l.defaultMarginPercent, price: null }
    }),
    initialStock: '',
  }
}

/**
 * Alta o edición de una refacción. Se usa en su propia página y en el alta
 * rápida desde la cotización (`compact`: solo lo indispensable).
 */
export function PartForm({
  part,
  compact,
  defaultName,
  defaults,
  onSaved,
  onCancel,
}: {
  part?: Part
  compact?: boolean
  defaultName?: string
  /** Datos propuestos para el alta (por ejemplo, por la IA desde una factura). */
  defaults?: Partial<CreatePartFormValues>
  onSaved: (p: Part) => void
  onCancel: () => void
}) {
  const { data: lists } = useQuery(priceListsQueryOptions)
  if (!lists) return <p className="text-muted-foreground">Cargando…</p>
  return (
    <PartFormInner
      lists={lists}
      part={part}
      compact={compact}
      defaultName={defaultName}
      defaults={defaults}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  )
}

function PartFormInner({
  lists,
  part,
  compact,
  defaultName,
  defaults,
  onSaved,
  onCancel,
}: {
  lists: PriceList[]
  part?: Part
  compact?: boolean
  defaultName?: string
  defaults?: Partial<CreatePartFormValues>
  onSaved: (p: Part) => void
  onCancel: () => void
}) {
  const save = useSavePart()
  const form = useForm<CreatePartFormValues, unknown, CreatePartInput>({
    resolver: zodResolver(createPartSchema),
    defaultValues: part ? toFormValues(part, lists) : { ...blank(lists), name: defaultName ?? '', ...defaults },
  })
  const {
    register,
    formState: { errors, isSubmitting },
  } = form

  const [askLink, setAskLink] = useState<{ saved: Part; matches: PartSummary[] } | null>(null)
  const unlink = useUnlinkEquivalent()

  const onSubmit = form.handleSubmit(async ({ initialStock, ...data }) => {
    try {
      const saved = await save.mutateAsync(part ? { id: part.id, data } : { data: { ...data, initialStock } })
      toast.success(part ? 'Refacción actualizada' : `Refacción ${saved.code} dada de alta`)
      // Si comparte un número con otras, ya quedó como su equivalente: se avisa para confirmar o deshacer.
      if (!part) {
        const matches = await fetchEquivalents(saved.id).catch(() => [])
        if (matches.length) {
          setAskLink({ saved, matches })
          return
        }
      }
      onSaved(saved)
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  const input = (name: 'code' | 'name' | 'partNumber' | 'barcode' | 'shelfLocation' | 'minStock' | 'satProductKey' | 'satUnitKey' | 'lastCost' | 'initialStock') => ({
    id: `part-${name}`,
    autoComplete: 'off',
    'aria-invalid': !!errors[name],
    ...register(name),
  })

  if (askLink) {
    const { saved, matches } = askLink
    return (
      <div className="grid gap-4 rounded-lg border bg-background p-4">
        <p className="font-medium">{saved.name} comparte número con estas refacciones y quedó como su equivalente:</p>
        <ul className="grid gap-1 text-sm">
          {matches.map((m) => (
            <li key={m.id}>
              <span className="font-medium">{[m.brand?.name, m.partNumber].filter(Boolean).join(' ')}</span> {m.name}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button onClick={() => onSaved(saved)}>Correcto</Button>
          <Button
            variant="outline"
            onClick={async () => {
              for (const m of matches) await unlink.mutateAsync({ id: saved.id, otherId: m.id }).catch((e) => toast.error(readApiError(e).message))
              toast.success('Ya no son equivalentes')
              onSaved(saved)
            }}
          >
            No son equivalentes
          </Button>
        </div>
      </div>
    )
  }

  return (
    <FormProvider {...form}>
      <form
        // En el alta rápida el formulario vive dentro de otro (la partida): en React el submit
        // atraviesa el portal del diálogo y llegaría al de afuera.
        onSubmit={(e) => {
          e.stopPropagation()
          void onSubmit(e)
        }}
        noValidate
        aria-label={part ? 'Editar refacción' : 'Nueva refacción'} className="grid gap-6">
        <section className="grid gap-4 sm:grid-cols-6">
          <div className="sm:col-span-4">
            <Field id="part-name" label="Nombre" error={errors.name?.message}>
              <Input autoFocus placeholder="Filtro de aceite" {...input('name')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="part-code" label="Código (vacío = automático)" error={errors.code?.message}>
              <Input className="uppercase" placeholder="P-000123" {...input('code')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <BrandSelect />
          </div>
          <div className="sm:col-span-2">
            <Field id="part-partNumber" label="Número de parte" error={errors.partNumber?.message}>
              <Input placeholder="GP-153" {...input('partNumber')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="part-unit" label="Unidad" error={errors.unit?.message}>
              <NativeSelect id="part-unit" {...register('unit')}>
                {PART_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {PART_UNIT_LABELS[u]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          {compact ? null : (
            <>
              <div className="sm:col-span-2">
                <CategorySelect />
              </div>
              <div className="sm:col-span-2">
                <Field id="part-origin" label="Tipo de pieza (opcional)" error={errors.origin?.message}>
                  <NativeSelect
                    id="part-origin"
                    {...register('origin', { setValueAs: (v: string | null) => (v ? v : null) })}
                  >
                    <option value="">—</option>
                    {PART_ORIGINS.map((o) => (
                      <option key={o} value={o}>
                        {PART_ORIGIN_LABELS[o]}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field id="part-barcode" label="Código de barras (opcional)" error={errors.barcode?.message}>
                  <Input {...input('barcode')} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field id="part-shelfLocation" label="Ubicación (opcional)" error={errors.shelfLocation?.message}>
                  <Input placeholder="Anaquel 3-B" {...input('shelfLocation')} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field id="part-minStock" label="Existencia mínima (opcional)" error={errors.minStock?.message}>
                  <Input inputMode="decimal" {...input('minStock')} />
                </Field>
              </div>
            </>
          )}
        </section>

        <PricesSection />

        {part ? null : (
          <section className="grid gap-4 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <Field id="part-initialStock" label="Existencia inicial (opcional)" error={errors.initialStock?.message}>
                <Input inputMode="decimal" placeholder="0" {...input('initialStock')} />
              </Field>
            </div>
          </section>
        )}

        {compact ? null : (
          <>
            <ReferencesSection />
            <section className="grid gap-4 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <Field id="part-satProductKey" label="Clave SAT (opcional)" error={errors.satProductKey?.message}>
                  <Input inputMode="numeric" placeholder="De la categoría" {...input('satProductKey')} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field id="part-satUnitKey" label="Clave de unidad SAT (opcional)" error={errors.satUnitKey?.message}>
                  <Input className="uppercase" placeholder="De la unidad" {...input('satUnitKey')} />
                </Field>
              </div>
              <div className="flex items-end pb-2 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" {...register('active')} /> Activa
                </label>
              </div>
              <div className="sm:col-span-6">
                <Field id="part-notes" label="Notas (opcional)" error={errors.notes?.message}>
                  <Textarea id="part-notes" rows={2} {...register('notes')} />
                </Field>
              </div>
            </section>
          </>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : part ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </div>
      </form>
    </FormProvider>
  )
}

/** Selector con alta en el momento ("+ Nueva"): marcas y categorías. */
function CreatableSelect({
  id,
  label,
  field,
  options,
  onCreate,
  error,
}: {
  id: string
  label: string
  field: 'brandId' | 'categoryId'
  options: { id: string; name: string }[]
  onCreate: (name: string) => Promise<{ id: string }>
  error?: string
}) {
  const { register, setValue } = useFormContext<CreatePartFormValues>()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  async function create() {
    if (!name.trim()) return
    try {
      const created = await onCreate(name.trim())
      setValue(field, created.id, { shouldDirty: true })
      setAdding(false)
      setName('')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <Field id={id} label={label} error={error}>
      {adding ? (
        <div className="flex gap-1">
          <Input
            id={id}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void create()
              }
              if (e.key === 'Escape') setAdding(false)
            }}
          />
          <Button type="button" size="sm" onClick={create}>
            Crear
          </Button>
        </div>
      ) : (
        <NativeSelect
          id={id}
          {...register(field, {
            setValueAs: (v: string | null) => (v ? v : null),
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
              if (e.target.value === '__new') {
                setValue(field, null)
                setAdding(true)
              }
            },
          })}
        >
          <option value="">—</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
          <option value="__new">+ Nueva…</option>
        </NativeSelect>
      )}
    </Field>
  )
}

function BrandSelect() {
  const { data = [] } = useQuery(brandsQueryOptions)
  const save = useSaveBrand()
  const { formState } = useFormContext<CreatePartFormValues>()
  return (
    <CreatableSelect
      id="part-brandId"
      label="Marca (opcional)"
      field="brandId"
      options={data}
      onCreate={(name) => save.mutateAsync({ data: { name, priority: 0 } })}
      error={formState.errors.brandId?.message}
    />
  )
}

function CategorySelect() {
  const { data = [] } = useQuery(categoriesQueryOptions)
  const save = useSaveCategory()
  const { formState } = useFormContext<CreatePartFormValues>()
  return (
    <CreatableSelect
      id="part-categoryId"
      label="Categoría (opcional)"
      field="categoryId"
      options={data}
      onCreate={(name) => save.mutateAsync({ data: { name, satProductKey: null } })}
      error={formState.errors.categoryId?.message}
    />
  )
}

/** Último costo y precio por lista: con margen (se calcula) o fijo. */
function PricesSection() {
  const { data: lists = [] } = useQuery(priceListsQueryOptions)
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<CreatePartFormValues>()
  const prices = watch('prices')
  const cost = costSchema().safeParse(watch('lastCost'))

  return (
    <section className="grid gap-3">
      <h2 className="font-medium">Costo y precios (sin IVA)</h2>
      <div className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-2">
          <Field id="part-lastCost" label="Último costo" error={errors.lastCost?.message}>
            <Input id="part-lastCost" inputMode="decimal" autoComplete="off" aria-invalid={!!errors.lastCost} {...register('lastCost')} />
          </Field>
        </div>
      </div>
      <div className="grid gap-2">
        {prices.map((p, i) => {
          const list = lists.find((l) => l.id === p.priceListId)
          const fixed = p.marginPercent === null
          const margin = marginSchema().safeParse(p.marginPercent ?? '')
          const err = errors.prices?.[i]
          return (
            <div key={p.priceListId} className="grid items-start gap-2 sm:grid-cols-[10rem_9rem_9rem_1fr]">
              <span className="pt-2 text-sm font-medium">{list?.name ?? 'Lista'}</span>
              <NativeSelect
                aria-label={`Tipo de precio ${list?.name ?? ''}`}
                value={fixed ? 'fixed' : 'margin'}
                onChange={(e) => {
                  if (e.target.value === 'fixed') {
                    setValue(`prices.${i}.marginPercent`, null)
                    setValue(`prices.${i}.price`, cost.success && margin.success ? priceFromCost(cost.data, margin.data) : '')
                  } else {
                    setValue(`prices.${i}.marginPercent`, list?.defaultMarginPercent ?? '0')
                    setValue(`prices.${i}.price`, null)
                  }
                }}
              >
                <option value="margin">Margen %</option>
                <option value="fixed">Precio fijo</option>
              </NativeSelect>
              {fixed ? (
                <Input
                  aria-label={`Precio ${list?.name ?? ''}`}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={!!err?.price}
                  {...register(`prices.${i}.price`)}
                />
              ) : (
                <Input
                  aria-label={`Margen ${list?.name ?? ''}`}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={!!err?.marginPercent}
                  {...register(`prices.${i}.marginPercent`)}
                />
              )}
              <span className="pt-2 text-sm text-muted-foreground tabular-nums">
                {!fixed && cost.success && margin.success ? `= ${formatMoney(priceFromCost(cost.data, margin.data))}` : null}
                {err?.price?.message || err?.marginPercent?.message ? (
                  <span className="text-destructive">{err.price?.message ?? err.marginPercent?.message}</span>
                ) : null}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** Números originales y de otras marcas que la refacción reemplaza (equivalencias). */
function ReferencesSection() {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<CreatePartFormValues>()
  const { fields, append, remove } = useFieldArray({ control, name: 'references' })
  return (
    <details className="grid gap-3" open={fields.length > 0}>
      <summary className="cursor-pointer font-medium">
        Número original y otros números (opcional)
        <span className="block text-sm font-normal text-muted-foreground">
          El número de la armadora que viene en la caja. Las refacciones con el mismo número salen como equivalentes.
        </span>
      </summary>
      {fields.map((f, i) => (
        <div key={f.id} className="grid items-start gap-2 sm:grid-cols-[10rem_1fr_1fr_auto]">
          <NativeSelect aria-label="Tipo de número" {...register(`references.${i}.kind`)}>
            {PART_REFERENCE_KINDS.map((k) => (
              <option key={k} value={k}>
                {PART_REFERENCE_KIND_LABELS[k]}
              </option>
            ))}
          </NativeSelect>
          <Input aria-label="Marca del número" placeholder="Nissan" autoComplete="off" {...register(`references.${i}.brandName`)} />
          <div>
            <Input
              aria-label="Número"
              placeholder="15208-65F0E"
              autoComplete="off"
              aria-invalid={!!errors.references?.[i]?.number}
              {...register(`references.${i}.number`)}
            />
            {errors.references?.[i]?.number ? (
              <p className="text-sm text-destructive">{errors.references[i].number.message}</p>
            ) : null}
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Quitar número" onClick={() => remove(i)}>
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => append({ kind: 'oe', brandName: '', number: '' })}>
          <Plus aria-hidden /> Agregar número
        </Button>
      </div>
    </details>
  )
}

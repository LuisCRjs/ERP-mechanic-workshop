import {
  type CreatePartFormValues,
  type CreatePartInput,
  createPartSchema,
  costSchema,
  formatMoney,
  marginSchema,
  moneySchema,
  type Part,
  type PartSummary,
  PART_ORIGIN_LABELS,
  PART_ORIGINS,
  PART_REFERENCE_KIND_LABELS,
  PART_REFERENCE_KINDS,
  PART_UNIT_LABELS,
  PART_UNIT_SAT_KEYS,
  PART_UNITS,
  type PriceList,
  priceFromCost,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { FormProvider, useFieldArray, useForm, useFormContext } from 'react-hook-form'
import { toast } from 'sonner'
import { errorProps, Field, FieldError } from '@/components/field'
import { ErrorSummary, FormActions } from '@/components/form-actions'
import { FormCard, FormHeader, FormPart, formPageClass, MoreFields } from '@/components/form-page'
import { NativeSelect } from '@/components/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { showServerErrors } from '@/features/orders/server-errors'
import { SatKeyField } from '@/features/sat/sat-key-field'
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
import { shortCost } from './short-cost'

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
    minStock: p.minStock ? String(Number(p.minStock)) : '',
    satProductKey: p.satProductKey ?? '',
    satUnitKey: p.satUnitKey ?? '',
    lastCost: shortCost(p.lastCost ?? '0'),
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
 * Alta o edición de una refacción: lo indispensable a la vista y todo lo demás
 * en "Más datos". Es una pantalla, o va dentro de una ventana (`compact`: sin
 * título ni barra fija; la ventana cuida lo escrito con `onDirtyChange`).
 */
export function PartForm({
  part,
  compact,
  defaultName,
  defaults,
  onDirtyChange,
  onSaved,
  onCancel,
}: {
  part?: Part
  compact?: boolean
  defaultName?: string
  /** Datos propuestos para el alta (por ejemplo, por la IA desde una factura). */
  defaults?: Partial<CreatePartFormValues>
  /** Avisa si hay algo escrito sin guardar. */
  onDirtyChange?: (dirty: boolean) => void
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
      onDirtyChange={onDirtyChange}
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
  onDirtyChange,
  onSaved,
  onCancel,
}: {
  lists: PriceList[]
  part?: Part
  compact?: boolean
  defaultName?: string
  defaults?: Partial<CreatePartFormValues>
  onDirtyChange?: (dirty: boolean) => void
  onSaved: (p: Part) => void
  onCancel: () => void
}) {
  const save = useSavePart()
  const form = useForm<CreatePartFormValues, unknown, CreatePartInput>({
    resolver: zodResolver(createPartSchema),
    defaultValues: part ? toFormValues(part, lists) : { ...blank(lists), name: defaultName ?? '', ...defaults },
    shouldFocusError: false,
  })
  const {
    register,
    formState: { errors, isDirty, isSubmitting },
  } = form
  const { allowLeaving, leaveDialog } = useUnsavedChanges(isDirty, { enabled: !compact })
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange])

  const [askLink, setAskLink] = useState<{ saved: Part; matches: PartSummary[] } | null>(null)
  const unlink = useUnlinkEquivalent()

  const onSubmit = form.handleSubmit(async ({ initialStock, ...data }) => {
    try {
      const saved = await save.mutateAsync(part ? { id: part.id, data } : { data: { ...data, initialStock } })
      allowLeaving()
      onDirtyChange?.(false)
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

  const input = (name: 'code' | 'name' | 'partNumber' | 'barcode' | 'shelfLocation' | 'minStock' | 'lastCost' | 'initialStock') => ({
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

  const basics = (
    <>
      <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-6">
        <div className="col-span-2 sm:col-span-6">
          <Field id="part-name" label="Nombre" error={errors.name?.message}>
            <Input autoFocus placeholder="Filtro de aceite" {...input('name')} />
          </Field>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <BrandSelect />
        </div>
        <div className="col-span-2 sm:col-span-3">
          <Field id="part-partNumber" label="Número de parte (opcional)" error={errors.partNumber?.message}>
            <Input placeholder="GP-153" {...input('partNumber')} />
          </Field>
        </div>
        <div className="col-span-2">
          <Field id="part-lastCost" label="Costo sin IVA" error={errors.lastCost?.message}>
            <Input inputMode="decimal" placeholder="$0.00" {...input('lastCost')} />
          </Field>
        </div>
        {part ? null : (
          <div className="sm:col-span-2">
            <Field id="part-initialStock" label="Cuántas hay" error={errors.initialStock?.message}>
              <Input inputMode="decimal" placeholder="0" {...input('initialStock')} />
            </Field>
          </div>
        )}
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
      </div>
      <PricesSection />
      <PartSatKey />
    </>
  )
  const more = (
    <MorePartFields inset={!compact}>
      <MorePartGroup inset={!compact}>
        <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-6">
          <div className="col-span-2">
            <CategorySelect />
          </div>
          <div className="col-span-2">
            <Field id="part-shelfLocation" label="Ubicación (opcional)" error={errors.shelfLocation?.message}>
              <Input placeholder="Anaquel 3-B" {...input('shelfLocation')} />
            </Field>
          </div>
          <div className="col-span-2">
            <Field id="part-minStock" label="Avisar si quedan menos de (opcional)" error={errors.minStock?.message}>
              <Input inputMode="decimal" {...input('minStock')} />
            </Field>
          </div>
          <div className="col-span-2">
            <Field id="part-code" label="Código (opcional)" error={errors.code?.message}>
              <Input className="uppercase placeholder:normal-case" placeholder="Automático" {...input('code')} />
            </Field>
          </div>
          <div className="col-span-2">
            <Field id="part-origin" label="Tipo de pieza (opcional)" error={errors.origin?.message}>
              <NativeSelect id="part-origin" {...register('origin', { setValueAs: (v: string | null) => (v ? v : null) })}>
                <option value="">—</option>
                {PART_ORIGINS.map((o) => (
                  <option key={o} value={o}>
                    {PART_ORIGIN_LABELS[o]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="col-span-2">
            <Field id="part-barcode" label="Código de barras (opcional)" error={errors.barcode?.message}>
              <Input {...input('barcode')} />
            </Field>
          </div>
        </div>
      </MorePartGroup>
      <ReferencesSection inset={!compact} />
      <MorePartGroup title="Para facturar" inset={!compact}>
        <PartSatUnit />
      </MorePartGroup>
      <MorePartGroup inset={!compact}>
        <Field id="part-notes" label="Notas (opcional)" error={errors.notes?.message}>
          <Textarea id="part-notes" rows={2} {...register('notes')} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" {...register('active')} /> En uso (las dadas de baja no se pueden elegir)
        </label>
      </MorePartGroup>
    </MorePartFields>
  )
  const submitLabel = part ? 'Guardar cambios' : 'Dar de alta'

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
        aria-label={part ? 'Editar refacción' : 'Nueva refacción'}
        className={compact ? 'grid min-w-0 gap-4' : formPageClass}
      >
        {compact ? (
          <>
            {basics}
            <div className="border-y">{more}</div>
            <ErrorSummary control={form.control} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Guardando…' : submitLabel}
              </Button>
            </div>
          </>
        ) : (
          <>
            <FormHeader
              back={{ to: '/parts', label: 'Refacciones' }}
              title={part ? <>Editar <span className="font-mono">{part.code}</span></> : 'Nueva refacción'}
            />
            <FormCard className="w-full max-w-4xl">
              <FormPart>{basics}</FormPart>
              {more}
            </FormCard>
            <FormActions control={form.control} submitting={isSubmitting} submitLabel={submitLabel} onCancel={onCancel} />
            {leaveDialog}
          </>
        )}
      </form>
    </FormProvider>
  )
}

/** Con qué clave del SAT se factura: se propone por el nombre, o se queda la de su categoría. */
function PartSatKey() {
  const {
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<CreatePartFormValues>()
  const { data: categories = [] } = useQuery(categoriesQueryOptions)
  const inherited = categories.find((c) => c.id === watch('categoryId'))?.satProductKey
  return (
    <SatKeyField
      id="part-satProductKey"
      label="Clave del SAT (opcional)"
      catalog="part"
      name={watch('name')}
      value={watch('satProductKey') ?? ''}
      fallback={inherited ? { key: inherited, from: 'De la categoría' } : null}
      error={errors.satProductKey?.message}
      onChange={(key) => setValue('satProductKey', key, { shouldDirty: true, shouldValidate: true })}
    />
  )
}

function PartSatUnit() {
  const {
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<CreatePartFormValues>()
  return (
    <SatKeyField
      id="part-satUnitKey"
      label="Unidad del SAT"
      catalog="unit"
      value={watch('satUnitKey') ?? ''}
      fallback={{ key: PART_UNIT_SAT_KEYS[watch('unit')], from: 'De la unidad' }}
      error={errors.satUnitKey?.message}
      onChange={(key) => setValue('satUnitKey', key, { shouldDirty: true, shouldValidate: true })}
    />
  )
}

const MORE_FIELDS = ['categoryId', 'shelfLocation', 'minStock', 'code', 'origin', 'barcode', 'references', 'satUnitKey', 'notes'] as const

/** "Más datos": cerrado dice qué hay adentro o, si ya se llenó algo (también la IA), qué. */
function MorePartFields({ inset, children }: { inset: boolean; children: ReactNode }) {
  const {
    watch,
    formState: { errors },
  } = useFormContext<CreatePartFormValues>()
  const { data: categories = [] } = useQuery(categoriesQueryOptions)
  const v = watch()
  const text = (value: string | null | undefined) => value?.trim() || null
  const minStock = text(v.minStock == null ? null : String(v.minStock))
  const count = v.references.filter((x) => x.number.trim()).length
  const filled = [
    categories.find((c) => c.id === v.categoryId)?.name,
    text(v.shelfLocation),
    minStock && `mínimo ${minStock}`,
    text(v.code),
    v.origin && PART_ORIGIN_LABELS[v.origin],
    text(v.barcode) && 'código de barras',
    count ? (count === 1 ? '1 número más' : `${count} números más`) : null,
    text(v.satUnitKey) && 'unidad del SAT',
    text(v.notes) && 'notas',
    v.active === false && 'dada de baja',
  ].filter(Boolean)
  return (
    <MoreFields
      title="Más datos"
      summary={filled.length ? filled.join(', ') : 'Categoría, ubicación, códigos, otros números y notas'}
      errors={MORE_FIELDS.filter((f) => errors[f]).length}
      inset={inset}
    >
      <div className={inset ? 'divide-y' : 'grid gap-5 pb-4'}>{children}</div>
    </MoreFields>
  )
}

function MorePartGroup({ title, action, inset, children }: { title?: ReactNode; action?: ReactNode; inset: boolean; children?: ReactNode }) {
  return (
    <div className={`grid gap-4 ${inset ? 'p-4 sm:px-6 sm:py-5' : ''}`}>
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3 className="text-sm font-semibold">{title}</h3>
          {action}
        </div>
      ) : null}
      {children}
    </div>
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
  const { register, setValue, watch } = useFormContext<CreatePartFormValues>()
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
          // Las opciones llegan después: sin esto, al editar se vería vacío lo que ya tiene.
          value={watch(field) ?? ''}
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

/** Precio en cada lista, calculado con el costo; para cambiar el margen o poner uno fijo se abre. */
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
  const rows = prices.map((p) => {
    const fixed = p.marginPercent === null
    const margin = marginSchema().safeParse(p.marginPercent ?? '')
    const fixedPrice = moneySchema().safeParse(p.price)
    return {
      list: lists.find((l) => l.id === p.priceListId),
      fixed,
      margin,
      result: fixed ? (fixedPrice.success ? fixedPrice.data : null) : cost.success && margin.success ? priceFromCost(cost.data, margin.data) : null,
    }
  })
  const known = rows.filter((x) => x.result !== null)
  const [open, setOpen] = useState(false)
  const hasError = !!errors.prices
  useEffect(() => {
    if (hasError) setOpen(true)
  }, [hasError])

  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group min-w-0 text-sm">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring touch:min-h-11 [&::-webkit-details-marker]:hidden">
        <span>
          {known.length ? (
            <>
              Se venderá sin IVA en{' '}
              {known.map((x, i) => (
                <span key={i}>
                  {i === 0 ? null : i === known.length - 1 ? ' y ' : ', '}
                  <span className="font-semibold tabular-nums">{formatMoney(x.result!)}</span> {x.list?.name}
                </span>
              ))}
              .
            </>
          ) : (
            <span className="text-muted-foreground">Escribe el costo para calcular los precios.</span>
          )}
        </span>
        <span className="py-1 underline underline-offset-4 touch:py-3">{open ? 'Cerrar precios' : 'Cambiar precios'}</span>
      </summary>
      <div className="grid gap-4 pt-3">
        {prices.map((p, i) => {
          const { list, fixed, margin, result } = rows[i]!
          const err = errors.prices?.[i]
          const id = `part-price-${i}`
          const message = err?.price?.message ?? err?.marginPercent?.message
          return (
            <div key={p.priceListId} className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[10rem_9rem_9rem_1fr]">
              <span className="font-medium max-sm:col-span-2 sm:pt-2">{list?.name ?? 'Lista'}</span>
              <NativeSelect
                aria-label={`Tipo de precio ${list?.name ?? ''}`}
                value={fixed ? 'fixed' : 'margin'}
                onChange={(e) => {
                  if (e.target.value === 'fixed') {
                    setValue(`prices.${i}.marginPercent`, null, { shouldDirty: true })
                    setValue(`prices.${i}.price`, cost.success && margin.success ? priceFromCost(cost.data, margin.data) : '', { shouldDirty: true })
                  } else {
                    setValue(`prices.${i}.marginPercent`, list?.defaultMarginPercent ?? '0', { shouldDirty: true })
                    setValue(`prices.${i}.price`, null, { shouldDirty: true })
                  }
                }}
              >
                <option value="margin">Margen %</option>
                <option value="fixed">Precio fijo</option>
              </NativeSelect>
              <Input
                key={fixed ? 'price' : 'margin'}
                aria-label={`${fixed ? 'Precio' : 'Margen'} ${list?.name ?? ''}`}
                inputMode="decimal"
                autoComplete="off"
                {...errorProps(id, message)}
                {...register(fixed ? `prices.${i}.price` : `prices.${i}.marginPercent`)}
              />
              <div className="max-sm:col-span-2 sm:pt-2">
                {message ? (
                  <FieldError id={id}>{message}</FieldError>
                ) : !fixed && result !== null ? (
                  <span className="text-muted-foreground tabular-nums">= {formatMoney(result)}</span>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
    </details>
  )
}

/** Números originales y de otras marcas que la refacción reemplaza (equivalencias). */
function ReferencesSection({ inset }: { inset: boolean }) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<CreatePartFormValues>()
  const { fields, append, remove } = useFieldArray({ control, name: 'references' })
  return (
    <MorePartGroup
      inset={inset}
      title={
        <>
          Número original y otros números
          <span className="block text-sm font-normal text-muted-foreground">Los que vienen en la caja.</span>
        </>
      }
      action={
        <Button type="button" variant="outline" onClick={() => append({ kind: 'oe', brandName: '', number: '' })}>
          <Plus aria-hidden /> Agregar número
        </Button>
      }
    >
      {fields.map((f, i) => {
        const id = `part-reference-${i}`
        const message = errors.references?.[i]?.number?.message
        return (
          <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[10rem_1fr_1fr_auto]">
            <NativeSelect aria-label="Tipo de número" {...register(`references.${i}.kind`)}>
              {PART_REFERENCE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PART_REFERENCE_KIND_LABELS[k]}
                </option>
              ))}
            </NativeSelect>
            <Button type="button" variant="ghost" size="icon" className="sm:order-last" aria-label="Quitar número" onClick={() => remove(i)}>
              <X aria-hidden />
            </Button>
            <Input className="max-sm:col-span-2" aria-label="Marca del número" placeholder="Nissan" autoComplete="off" {...register(`references.${i}.brandName`)} />
            <div className="grid gap-1.5 max-sm:col-span-2">
              <Input aria-label="Número" placeholder="15208-65F0E" autoComplete="off" {...errorProps(id, message)} {...register(`references.${i}.number`)} />
              <FieldError id={id}>{message}</FieldError>
            </div>
          </div>
        )
      })}
    </MorePartGroup>
  )
}

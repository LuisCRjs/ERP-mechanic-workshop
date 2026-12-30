import {
  type Brand,
  brandInputSchema,
  type Category,
  categoryInputSchema,
  formatQuantity,
  type PriceList,
  priceListInputSchema,
  can,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { type FieldValues, type Path, type PathValue, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { Field } from '@/components/field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCurrentUser } from '@/features/auth/session'
import { showServerErrors } from '@/features/orders/server-errors'
import type { SatCatalog } from '@/features/sat/api'
import { SatKeyField } from '@/features/sat/sat-key-field'
import { serviceCategoriesQueryOptions, useSaveServiceCategory } from '@/features/services/api'
import { brandsQueryOptions, categoriesQueryOptions, priceListsQueryOptions, useSaveBrand, useSaveCategory, useSavePriceList } from './api'

type FieldDef = { name: string; label: string; type?: 'text' | 'number' | 'checkbox'; /** Clave del SAT, propuesta por el nombre. */ sat?: SatCatalog; adminOnly?: boolean }

/** Diálogo genérico de alta/edición para catálogos sencillos. */
function CatalogDialog<V extends FieldValues>({
  title,
  open,
  values,
  schema,
  fields,
  onSave,
  onClose,
}: {
  title: string
  open: boolean
  values: V
  schema: z.ZodType
  fields: FieldDef[]
  onSave: (data: V) => Promise<unknown>
  onClose: () => void
}) {
  const me = useCurrentUser()
  const form = useForm<V>({ resolver: zodResolver(schema as never) as never, defaultValues: values as never })
  const {
    register,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = form
  useEffect(() => {
    if (open) reset(values)
  }, [open, values, reset])

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      await onSave(data)
      toast.success('Guardado')
      onClose()
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form id="catalog-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          {fields
            .filter((f) => !f.adminOnly || can(me.role, 'inventory.manage'))
            .map((f) =>
              f.sat ? (
                <SatKeyField
                  key={f.name}
                  id={`catalog-${f.name}`}
                  label={f.label}
                  catalog={f.sat}
                  name={String(watch('name' as Path<V>) ?? '')}
                  value={String(watch(f.name as Path<V>) ?? '')}
                  error={errors[f.name]?.message as string | undefined}
                  onChange={(key) => setValue(f.name as Path<V>, key as PathValue<V, Path<V>>, { shouldDirty: true, shouldValidate: true })}
                />
              ) : f.type === 'checkbox' ? (
                <label key={f.name} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" {...register(f.name as Path<V>)} /> {f.label}
                </label>
              ) : (
                <Field key={f.name} id={`catalog-${f.name}`} label={f.label} error={errors[f.name]?.message as string | undefined}>
                  <Input
                    id={`catalog-${f.name}`}
                    autoComplete="off"
                    inputMode={f.type === 'number' ? 'decimal' : undefined}
                    {...register(f.name as Path<V>)}
                  />
                </Field>
              ),
            )}
        </form>
        <DialogFooter>
          <Button variant="outline" type="button" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="catalog-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Sección con la lista de un catálogo y su botón de alta. */
function Section<T extends { id: string; name: string }>({
  title,
  description,
  items,
  canCreate,
  canEdit,
  detail,
  onEdit,
}: {
  title: string
  description: string
  items: T[]
  canCreate: boolean
  canEdit: boolean
  detail?: (t: T) => React.ReactNode
  onEdit: (t: T | null) => void
}) {
  return (
    <section className="grid content-start gap-3 rounded-xl border bg-card p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-medium">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {canCreate ? (
          <Button size="sm" variant="outline" onClick={() => onEdit(null)}>
            <Plus aria-hidden /> Agregar
          </Button>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay nada aquí.</p>
      ) : (
        <ul className="divide-y text-sm">
          {items.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 wrap-anywhere">
                {t.name} {detail ? <span className="text-muted-foreground">{detail(t)}</span> : null}
              </span>
              {canEdit ? (
                <Button variant="ghost" size="icon" aria-label={`Editar ${t.name}`} onClick={() => onEdit(t)}>
                  <Pencil aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

type Editing =
  | { kind: 'brand'; item: Brand | null }
  | { kind: 'category'; item: Category | null }
  | { kind: 'serviceCategory'; item: Category | null }
  | { kind: 'priceList'; item: PriceList | null }
  | null

export function CatalogsPage() {
  const me = useCurrentUser()
  const admin = can(me.role, 'inventory.manage')
  const { data: brands = [] } = useQuery(brandsQueryOptions)
  const { data: categories = [] } = useQuery(categoriesQueryOptions)
  const { data: serviceCategories = [] } = useQuery(serviceCategoriesQueryOptions)
  const { data: lists = [] } = useQuery(priceListsQueryOptions)
  const saveBrand = useSaveBrand()
  const saveCategory = useSaveCategory()
  const saveServiceCategory = useSaveServiceCategory()
  const savePriceList = useSavePriceList()
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)
  const satFields = (sat: SatCatalog): FieldDef[] => [
    { name: 'name', label: 'Nombre' },
    { name: 'satProductKey', label: 'Clave del SAT que se propone (opcional)', sat },
  ]

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Catálogos</h1>
        <p className="text-muted-foreground">Marcas, categorías y listas de precios.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Section
          title="Listas de precios"
          description="Para dar distinto precio según el cliente."
          items={lists}
          canCreate={admin}
          canEdit={admin}
          detail={(l) => (
            <>
              · margen {formatQuantity(l.defaultMarginPercent)}%{' '}
              {l.isDefault ? <Badge variant="secondary">La de siempre</Badge> : null}
              {l.active ? null : ' · dada de baja'}
            </>
          )}
          onEdit={(item) => setEditing({ kind: 'priceList', item })}
        />
        <Section
          title="Marcas"
          description="Las de mayor prioridad salen primero."
          items={brands}
          canCreate
          canEdit={admin}
          detail={(b) => (b.priority ? `· prioridad ${b.priority}` : null)}
          onEdit={(item) => setEditing({ kind: 'brand', item })}
        />
        <Section
          title="Categorías de refacciones"
          description="Filtro de aceite, Balata delantera…"
          items={categories}
          canCreate
          canEdit
          detail={(c) => (c.satProductKey ? `· SAT ${c.satProductKey}` : null)}
          onEdit={(item) => setEditing({ kind: 'category', item })}
        />
        <Section
          title="Categorías de servicios"
          description="Afinación, Frenos, Alineación…"
          items={serviceCategories}
          canCreate
          canEdit
          detail={(c) => (c.satProductKey ? `· SAT ${c.satProductKey}` : null)}
          onEdit={(item) => setEditing({ kind: 'serviceCategory', item })}
        />
      </div>

      {editing?.kind === 'brand' ? (
        <CatalogDialog
          open
          title={editing.item ? 'Editar marca' : 'Nueva marca'}
          values={{ name: editing.item?.name ?? '', priority: String(editing.item?.priority ?? 0) }}
          schema={brandInputSchema}
          fields={[
            { name: 'name', label: 'Nombre' },
            { name: 'priority', label: 'Prioridad (0 a 100)', type: 'number', adminOnly: true },
          ]}
          onSave={(data) => saveBrand.mutateAsync({ id: editing.item?.id, data: brandInputSchema.parse(data) })}
          onClose={close}
        />
      ) : null}
      {editing?.kind === 'category' || editing?.kind === 'serviceCategory' ? (
        <CatalogDialog
          open
          title={editing.item ? 'Editar categoría' : 'Nueva categoría'}
          values={{ name: editing.item?.name ?? '', satProductKey: editing.item?.satProductKey ?? '' }}
          schema={categoryInputSchema}
          fields={satFields(editing.kind === 'category' ? 'part' : 'labor')}
          onSave={(data) => {
            const parsed = categoryInputSchema.parse(data)
            return editing.kind === 'category'
              ? saveCategory.mutateAsync({ id: editing.item?.id, data: parsed })
              : saveServiceCategory.mutateAsync({ id: editing.item?.id, data: parsed })
          }}
          onClose={close}
        />
      ) : null}
      {editing?.kind === 'priceList' ? (
        <CatalogDialog
          open
          title={editing.item ? 'Editar lista de precios' : 'Nueva lista de precios'}
          values={{
            name: editing.item?.name ?? '',
            defaultMarginPercent: editing.item?.defaultMarginPercent ?? '',
            position: String(editing.item?.position ?? lists.length),
            isDefault: editing.item?.isDefault ?? false,
            active: editing.item?.active ?? true,
          }}
          schema={priceListInputSchema}
          fields={[
            { name: 'name', label: 'Nombre' },
            { name: 'defaultMarginPercent', label: 'Margen que se propone %', type: 'number' },
            { name: 'position', label: 'Orden', type: 'number' },
            { name: 'isDefault', label: 'La de siempre: se usa si el cliente no tiene otra', type: 'checkbox' },
            { name: 'active', label: 'Activa', type: 'checkbox' },
          ]}
          onSave={(data) => savePriceList.mutateAsync({ id: editing.item?.id, data: priceListInputSchema.parse(data) })}
          onClose={close}
        />
      ) : null}
    </div>
  )
}

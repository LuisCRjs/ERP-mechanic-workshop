import {
  formatMoney,
  formatQuantity,
  LABOR_MODE_LABELS,
  LABOR_MODES,
  type SearchServicesInput,
  type Service,
  type ServiceFormValues,
  type ServiceInput,
  serviceInputSchema,
  can,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { DataList, InTable, rowLinkClass } from '@/components/data-list'
import { EmptyState } from '@/components/empty-state'
import { Field } from '@/components/field'
import { FilterToggle } from '@/components/filter-toggle'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { SearchBox } from '@/components/search-box'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { showServerErrors } from '@/features/orders/server-errors'
import { SatKeyField } from '@/features/sat/sat-key-field'
import { serviceCategoriesQueryOptions, servicesQueryOptions, useSaveService } from './api'

/** "$450.00" o "4 h × tarifa". */
export const servicePriceLabel = (s: Pick<Service, 'laborMode' | 'price' | 'hours'>) =>
  s.laborMode === 'fixed' ? (s.price ? formatMoney(s.price) : '—') : `${formatQuantity(s.hours ?? '0')} h × tarifa`

export function ServicesPage({ filters, onSearch }: { filters: SearchServicesInput; onSearch: (f: SearchServicesInput) => void }) {
  const me = useCurrentUser()
  const canEdit = can(me.role, 'inventory.edit')
  const showPrices = can(me.role, 'prices.see')
  const { data, status, isPlaceholderData } = useQuery(servicesQueryOptions(filters))
  const [dialog, setDialog] = useState<{ service?: Service } | null>(null)

  const onText = useCallback((q: string | undefined) => onSearch({ ...filters, q, page: undefined }), [filters, onSearch])

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Servicios</h1>
          <p className="text-muted-foreground">Los trabajos que ofreces y cuánto cobras.</p>
        </div>
        {canEdit ? (
          <Button className="max-sm:w-full" onClick={() => setDialog({})}>
            <Plus aria-hidden /> Nuevo servicio
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <SearchBox label="Buscar servicios" placeholder="Nombre o código…" value={filters.q} onSearch={onText} autoFocus />
        <FilterToggle
          pressed={filters.active === false}
          onChange={(on) => onSearch({ ...filters, active: on ? false : undefined, page: undefined })}
        >
          Dados de baja
        </FilterToggle>
      </div>
      <DataList
        label="Servicios"
        rows={data?.items}
        rowKey={(s) => s.id}
        status={status}
        errorMessage="No se pudieron cargar los servicios."
        dimmed={isPlaceholderData}
        empty={
          filters.q || filters.active === false ? (
            <EmptyState
              title={filters.q ? `Nada coincide con “${filters.q}”` : 'No hay servicios dados de baja'}
              action={
                <Button variant="outline" onClick={() => onSearch({})}>
                  Quitar filtros
                </Button>
              }
            />
          ) : (
            <EmptyState title="Todavía no hay servicios">Agrega los trabajos que más haces para cotizarlos rápido.</EmptyState>
          )
        }
        columns={[
          {
            header: 'Servicio',
            slot: 'title',
            cell: (s) =>
              canEdit ? (
                <button type="button" className={rowLinkClass} onClick={() => setDialog({ service: s })}>
                  {s.name}
                </button>
              ) : (
                <span className="font-semibold">{s.name}</span>
              ),
          },
          { header: 'Código', slot: 'hidden', className: 'font-mono text-muted-foreground', cell: (s) => s.code },
          { header: 'Categoría', slot: 'detail', cell: (s) => s.category?.name ?? <InTable className="text-muted-foreground">—</InTable> },
          showPrices && { header: 'Precio', slot: 'amount', align: 'right', cell: servicePriceLabel },
          canEdit && {
            header: 'Acciones',
            hideHeader: true,
            slot: 'hidden',
            className: 'w-14 @2xl/list:py-1.5',
            cell: (s) => (
              <Button variant="ghost" size="icon" aria-label={`Editar ${s.name}`} onClick={() => setDialog({ service: s })}>
                <Pencil aria-hidden />
              </Button>
            ),
          },
        ]}
      />
      {data ? (
        <Pager
          total={data.total}
          page={data.page}
          perPage={data.perPage}
          noun={['servicio', 'servicios']}
          onPage={(page) => onSearch({ ...filters, page: page > 1 ? page : undefined })}
        />
      ) : null}
      <ServiceDialog open={dialog !== null} service={dialog?.service} onClose={() => setDialog(null)} />
    </div>
  )
}

const empty: ServiceFormValues = {
  code: '',
  name: '',
  categoryId: null,
  laborMode: 'fixed',
  price: '',
  hours: null,
  satProductKey: '',
  satUnitKey: '',
  active: true,
  notes: '',
}

function ServiceDialog({ open, service, onClose }: { open: boolean; service?: Service; onClose: () => void }) {
  const save = useSaveService()
  const { data: categories = [] } = useQuery(serviceCategoriesQueryOptions)
  const form = useForm<ServiceFormValues, unknown, ServiceInput>({ resolver: zodResolver(serviceInputSchema), defaultValues: empty })
  const {
    register,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = form

  useEffect(() => {
    if (!open) return
    reset(
      service
        ? {
            code: service.code,
            name: service.name,
            categoryId: service.category?.id ?? null,
            laborMode: service.laborMode,
            price: service.price,
            hours: service.hours,
            satProductKey: service.satProductKey ?? '',
            satUnitKey: service.satUnitKey ?? '',
            active: service.active,
            notes: service.notes ?? '',
          }
        : empty,
    )
  }, [open, service, reset])

  const hourly = watch('laborMode') === 'hourly'
  const inherited = categories.find((c) => c.id === watch('categoryId'))?.satProductKey

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      const saved = await save.mutateAsync({ id: service?.id, data })
      toast.success(service ? 'Servicio actualizado' : `Servicio ${saved.code} dado de alta`)
      onClose()
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{service ? 'Editar servicio' : 'Nuevo servicio'}</DialogTitle>
          <DialogDescription>Precios sin IVA.</DialogDescription>
        </DialogHeader>
        <form id="service-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="service-name" label="Nombre" error={errors.name?.message}>
              <Input id="service-name" autoFocus autoComplete="off" placeholder="Alineación y balanceo" {...register('name')} />
            </Field>
          </div>
          <Field id="service-laborMode" label="Cobro" error={errors.laborMode?.message}>
            <NativeSelect id="service-laborMode" {...register('laborMode')}>
              {LABOR_MODES.map((m) => (
                <option key={m} value={m}>
                  {LABOR_MODE_LABELS[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {hourly ? (
            <Field id="service-hours" label="Horas estándar" error={errors.hours?.message}>
              <Input id="service-hours" inputMode="decimal" autoComplete="off" {...register('hours')} />
            </Field>
          ) : (
            <Field id="service-price" label="Precio" error={errors.price?.message}>
              <Input id="service-price" inputMode="decimal" autoComplete="off" {...register('price')} />
            </Field>
          )}
          <div className="min-w-0 sm:col-span-2">
            <SatKeyField
              id="service-satProductKey"
              label="Clave del SAT (opcional)"
              catalog="labor"
              name={watch('name')}
              value={watch('satProductKey') ?? ''}
              fallback={inherited ? { key: inherited, from: 'De la categoría' } : null}
              error={errors.satProductKey?.message}
              onChange={(key) => setValue('satProductKey', key, { shouldDirty: true, shouldValidate: true })}
            />
          </div>
          <Field id="service-code" label="Código (vacío = automático)" error={errors.code?.message}>
            <Input id="service-code" className="uppercase" autoComplete="off" {...register('code')} />
          </Field>
          <Field id="service-categoryId" label="Categoría (opcional)" error={errors.categoryId?.message}>
            <NativeSelect id="service-categoryId" {...register('categoryId', { setValueAs: (v: string | null) => (v ? v : null) })}>
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...register('active')} /> Activo
            </label>
          </div>
          <div className="sm:col-span-2">
            <Field id="service-notes" label="Notas (opcional)" error={errors.notes?.message}>
              <Textarea id="service-notes" rows={2} {...register('notes')} />
            </Field>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" type="button" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="service-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : service ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

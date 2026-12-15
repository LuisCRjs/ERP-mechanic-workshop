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
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { Pager } from '@/components/pager'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/session'
import { MessageRow } from '@/features/inventory/parts-page'
import { canEditInventory, canSeePrices } from '@/features/inventory/permissions'
import { showServerErrors } from '@/features/orders/server-errors'
import { serviceCategoriesQueryOptions, servicesQueryOptions, useSaveService } from './api'

/** "$450.00" o "4 h × tarifa". */
export const servicePriceLabel = (s: Pick<Service, 'laborMode' | 'price' | 'hours'>) =>
  s.laborMode === 'fixed' ? (s.price ? formatMoney(s.price) : '—') : `${formatQuantity(s.hours ?? '0')} h × tarifa`

export function ServicesPage({ filters, onSearch }: { filters: SearchServicesInput; onSearch: (f: SearchServicesInput) => void }) {
  const me = useCurrentUser()
  const canEdit = canEditInventory(me.role)
  const showPrices = canSeePrices(me.role)
  const { data, isPending, isError, isPlaceholderData } = useQuery(servicesQueryOptions(filters))
  const [dialog, setDialog] = useState<{ service?: Service } | null>(null)

  const [text, setText] = useState(filters.q ?? '')
  useEffect(() => setText(filters.q ?? ''), [filters.q])
  useEffect(() => {
    const q = text.trim()
    if (q === (filters.q ?? '')) return
    const t = setTimeout(() => onSearch({ ...filters, q: q || undefined, page: undefined }), 300)
    return () => clearTimeout(t)
  }, [text, filters, onSearch])

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Servicios</h1>
          <p className="text-muted-foreground">Mano de obra a precio fijo o por horas × la tarifa del taller.</p>
        </div>
        {canEdit ? (
          <Button onClick={() => setDialog({})}>
            <Plus aria-hidden /> Nuevo servicio
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-md">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Buscar servicios" placeholder="Buscar…" className="pl-9" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filters.active === false}
            onChange={(e) => onSearch({ ...filters, active: e.target.checked ? false : undefined, page: undefined })}
          />
          Inactivos
        </label>
      </div>
      <div className="rounded-lg border bg-background">
        <Table className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Servicio</TableHead>
              <TableHead>Categoría</TableHead>
              {showPrices ? <TableHead className="text-right">Precio</TableHead> : null}
              {canEdit ? (
                <TableHead className="w-12">
                  <span className="sr-only">Acciones</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <MessageRow columns={5}>Cargando…</MessageRow>
            ) : isError ? (
              <MessageRow columns={5}>No se pudieron cargar los servicios.</MessageRow>
            ) : data.items.length === 0 ? (
              <MessageRow columns={5}>No hay servicios.</MessageRow>
            ) : (
              data.items.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-mono text-xs">{s.code}</TableCell>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell>{s.category?.name ?? '—'}</TableCell>
                  {showPrices ? <TableCell className="text-right tabular-nums">{servicePriceLabel(s)}</TableCell> : null}
                  {canEdit ? (
                    <TableCell>
                      <Button variant="ghost" size="icon" aria-label={`Editar ${s.name}`} onClick={() => setDialog({ service: s })}>
                        <Pencil aria-hidden />
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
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
          <Field id="service-satProductKey" label="Clave SAT (opcional)" error={errors.satProductKey?.message}>
            <Input id="service-satProductKey" inputMode="numeric" autoComplete="off" {...register('satProductKey')} />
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

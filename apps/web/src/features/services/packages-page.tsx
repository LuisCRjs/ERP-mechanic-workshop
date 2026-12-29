import { zodResolver } from '@hookform/resolvers/zod'
import {
  formatQuantity,
  PACKAGE_EXAMPLES,
  type ServicePackage,
  type ServicePackageFormValues,
  type ServicePackageInput,
  servicePackageInputSchema,
} from '@erp/shared'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { EmptyState } from '@/components/empty-state'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { DraftItemsFields } from '@/features/orders/draft-items-fields'
import { showServerErrors } from '@/features/orders/server-errors'
import { readApiError } from '@/lib/api'
import { packagesQueryOptions, useDeletePackage, useSavePackage } from './api'

const EMPTY: ServicePackageFormValues = { name: '', items: [] }

export const packageItemsText = (p: Pick<ServicePackage, 'items'>) =>
  p.items.map((i) => (Number(i.quantity) === 1 ? i.description : `${i.description} × ${formatQuantity(i.quantity)}`)).join(', ')

export function PackagesPage() {
  const { data, isError } = useQuery(packagesQueryOptions)
  const [editing, setEditing] = useState<{ id?: string; values: ServicePackageFormValues } | null>(null)
  const [deleting, setDeleting] = useState<ServicePackage | null>(null)

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Paquetes</h1>
          <p className="text-muted-foreground">Servicios que siempre llevan lo mismo, para cotizarlos rápido.</p>
        </div>
        <Button className="max-sm:w-full" onClick={() => setEditing({ values: EMPTY })}>
          <Plus aria-hidden /> Nuevo paquete
        </Button>
      </div>
      {isError ? (
        <p className="text-destructive">No se pudieron cargar los paquetes.</p>
      ) : !data ? (
        <p className="text-muted-foreground">Cargando…</p>
      ) : data.length === 0 ? (
        <EmptyState
          title="Todavía no hay paquetes"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {PACKAGE_EXAMPLES.map((values) => (
                <Button key={values.name} variant="outline" onClick={() => setEditing({ values })}>
                  {values.name}
                </Button>
              ))}
            </div>
          }
        >
          Empieza con uno de estos.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
          {data.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-4 p-4">
              <div className="grid min-w-0 gap-1">
                <h2 className="font-medium wrap-anywhere">{p.name}</h2>
                <p className="text-sm wrap-anywhere text-muted-foreground">{packageItemsText(p)}</p>
              </div>
              <div className="flex shrink-0">
                <Button variant="ghost" size="icon" aria-label={`Editar ${p.name}`} onClick={() => setEditing({ id: p.id, values: p })}>
                  <Pencil aria-hidden />
                </Button>
                <Button variant="ghost" size="icon" aria-label={`Borrar ${p.name}`} onClick={() => setDeleting(p)}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing ? <PackageDialog id={editing.id} values={editing.values} onClose={() => setEditing(null)} /> : null}
      {deleting ? <DeleteDialog pack={deleting} onClose={() => setDeleting(null)} /> : null}
    </div>
  )
}

function PackageDialog({ id, values, onClose }: { id?: string; values: ServicePackageFormValues; onClose: () => void }) {
  const save = useSavePackage()
  const [text, setText] = useState('')
  const form = useForm<ServicePackageFormValues, unknown, ServicePackageInput>({
    resolver: zodResolver(servicePackageInputSchema),
    defaultValues: {
      name: values.name,
      items: values.items.map((i) => ({ ...i, quantity: formatQuantity(String(i.quantity)) })),
    },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (data) => {
    if (text.trim()) {
      form.setError('items', { message: `Toca + para agregar “${text.trim()}” o bórralo` })
      return
    }
    try {
      await save.mutateAsync({ id, data })
      toast.success('Paquete guardado')
      onClose()
    } catch (err) {
      showServerErrors(err, form.setError)
    }
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[95svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{id ? 'Editar paquete' : 'Nuevo paquete'}</DialogTitle>
          <DialogDescription>Marca lo que lleva este servicio.</DialogDescription>
        </DialogHeader>
        <FormProvider {...form}>
          <form id="package-form" onSubmit={onSubmit} className="grid gap-4" noValidate>
            <Field id="package-name" label="Nombre" error={errors.name?.message}>
              <Input id="package-name" autoComplete="off" placeholder="Servicio menor" aria-invalid={!!errors.name} {...form.register('name')} />
            </Field>
            <DraftItemsFields listLabel="Lo que lleva" text={text} setText={setText} />
          </form>
        </FormProvider>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="package-form" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Guardar paquete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeleteDialog({ pack, onClose }: { pack: ServicePackage; onClose: () => void }) {
  const remove = useDeletePackage()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Borrar {pack.name}?</DialogTitle>
          <DialogDescription>Las órdenes donde ya lo usaste no cambian.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Volver
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate(pack.id, { onSuccess: onClose, onError: (err) => toast.error(readApiError(err).message) })}
          >
            Borrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

import {
  LOGO_MAX_BYTES,
  LOGO_TYPES,
  type Workshop,
  type WorkshopSettingsFormValues,
  type WorkshopSettingsInput,
  workshopSettingsSchema,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { ImageUp, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { type FieldPath, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { readApiError } from '@/lib/api'
import { logoUrl, useRemoveLogo, useSaveWorkshop, useUploadLogo } from './api'
import { AppearanceCard } from './appearance-card'
import { ImportSection } from './import-section'

const toFormValues = (w: Workshop): WorkshopSettingsFormValues => ({
  name: w.name,
  address: w.address ?? '',
  phone: w.phone ?? '',
  rfc: w.rfc ?? '',
  laborRate: w.laborRate,
  quoteValidityDays: String(w.quoteValidityDays),
  quoteTerms: w.quoteTerms ?? '',
})

/** Datos del taller: salen en la cotización y dan los valores por defecto (tarifa por hora). Solo admin. */
export function WorkshopPage({ workshop }: { workshop: Workshop }) {
  const save = useSaveWorkshop()
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<WorkshopSettingsFormValues, unknown, WorkshopSettingsInput>({
    resolver: zodResolver(workshopSettingsSchema),
    values: toFormValues(workshop),
  })

  const onSubmit = handleSubmit(async (data) => {
    try {
      reset(toFormValues(await save.mutateAsync(data)))
      toast.success('Datos del taller guardados')
    } catch (err) {
      const { message, fields } = readApiError(err)
      if (fields) {
        for (const [f, msgs] of Object.entries(fields)) {
          setError(f as FieldPath<WorkshopSettingsFormValues>, { message: msgs[0] })
        }
      } else toast.error(message)
    }
  })

  const input = (name: FieldPath<WorkshopSettingsFormValues>) => ({
    id: name,
    'aria-invalid': !!errors[name],
    ...register(name),
  })

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Taller</h1>
        <p className="text-muted-foreground">Estos datos salen en las cotizaciones.</p>
      </div>

      <LogoCard workshop={workshop} />
      <AppearanceCard workshop={workshop} />
      <ImportSection />

      <form onSubmit={onSubmit} noValidate className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Datos del taller</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field id="name" label="Nombre" error={errors.name?.message}>
                <Input autoComplete="off" {...input('name')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field id="address" label="Dirección (opcional)" error={errors.address?.message}>
                <Input autoComplete="off" {...input('address')} />
              </Field>
            </div>
            <Field id="phone" label="Teléfono (opcional)" error={errors.phone?.message}>
              <Input type="tel" inputMode="tel" autoComplete="off" {...input('phone')} />
            </Field>
            <Field id="rfc" label="RFC (opcional)" error={errors.rfc?.message}>
              <Input autoComplete="off" className="uppercase" {...input('rfc')} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cotizaciones</CardTitle>
            <CardDescription>Los precios se capturan sin IVA; la cotización suma el IVA 16%.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field id="laborRate" label="Tarifa de mano de obra por hora (sin IVA)" error={errors.laborRate?.message}>
              <Input inputMode="decimal" autoComplete="off" {...input('laborRate')} />
            </Field>
            <Field id="quoteValidityDays" label="Vigencia de la cotización (días)" error={errors.quoteValidityDays?.message}>
              <Input inputMode="numeric" autoComplete="off" {...input('quoteValidityDays')} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="quoteTerms" label="Condiciones al pie de la cotización (opcional)" error={errors.quoteTerms?.message}>
                <Textarea rows={4} placeholder="Precios sujetos a cambio sin previo aviso…" {...input('quoteTerms')} />
              </Field>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={isSubmitting || !isDirty}>
            {isSubmitting ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </div>
      </form>
    </div>
  )
}

function LogoCard({ workshop }: { workshop: Workshop }) {
  const upload = useUploadLogo()
  const remove = useRemoveLogo()
  const fileInput = useRef<HTMLInputElement>(null)

  async function onFile(file: File | undefined) {
    if (!file) return
    if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return toast.error('El logo debe ser PNG o JPG')
    if (file.size > LOGO_MAX_BYTES) return toast.error('El logo debe pesar máximo 1 MB')
    try {
      await upload.mutateAsync(file)
      toast.success('Logo actualizado')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  async function onRemove() {
    try {
      await remove.mutateAsync()
      toast.success('Logo eliminado')
    } catch (err) {
      toast.error(readApiError(err).message)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Logo</CardTitle>
        <CardDescription>PNG o JPG, máximo 1 MB. Aparece en el encabezado de la cotización.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-6">
        <div className="flex h-24 w-48 items-center justify-center rounded-md border bg-muted/40">
          {workshop.logoUpdatedAt ? (
            <img src={logoUrl(workshop.logoUpdatedAt)} alt="Logo del taller" className="max-h-20 max-w-44 object-contain" />
          ) : (
            <span className="text-sm text-muted-foreground">Sin logo</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInput}
            type="file"
            accept={LOGO_TYPES.join(',')}
            className="hidden"
            aria-label="Archivo del logo"
            onChange={(e) => {
              void onFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <Button type="button" variant="outline" disabled={upload.isPending} onClick={() => fileInput.current?.click()}>
            <ImageUp aria-hidden /> {upload.isPending ? 'Subiendo…' : workshop.logoUpdatedAt ? 'Cambiar logo' : 'Subir logo'}
          </Button>
          {workshop.logoUpdatedAt ? (
            <Button type="button" variant="ghost" disabled={remove.isPending} onClick={onRemove}>
              <Trash2 aria-hidden /> Quitar
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}

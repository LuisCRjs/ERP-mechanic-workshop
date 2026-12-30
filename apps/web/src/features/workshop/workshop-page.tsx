import {
  type Workshop,
  type WorkshopSettingsFormValues,
  type WorkshopSettingsInput,
  workshopSettingsSchema,
} from '@erp/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { ImageUp, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { type FieldPath, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Field } from '@/components/field'
import { NativeSelect } from '@/components/native-select'
import { TaxRegimeOptions } from '@/components/tax-options'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useUnsavedChanges } from '@/components/unsaved-changes'
import { AccountsCard } from '@/features/payments/accounts-card'
import { readApiError } from '@/lib/api'
import { CertificateCard } from '@/features/invoices/certificate-card'
import { prepareLogo } from '@/lib/resize-image'
import { logoUrl, useRemoveLogo, useSaveWorkshop, useUploadLogo } from './api'
import { AppearanceCard } from './appearance-card'
import { ImportSection } from './import-section'
import { SaveBar, SettingsSection } from './settings-section'
import { type WorkshopTab } from './workshop-tabs'

const toFormValues = (w: Workshop): WorkshopSettingsFormValues => ({
  name: w.name,
  address: w.address ?? '',
  phone: w.phone ?? '',
  email: w.email ?? '',
  rfc: w.rfc ?? '',
  legalName: w.legalName ?? '',
  taxRegime: w.taxRegime ?? '',
  postalCode: w.postalCode ?? '',
  laborRate: w.laborRate,
  quoteValidityDays: String(w.quoteValidityDays),
  quoteTerms: w.quoteTerms ?? '',
})


/** Lo que solo configura el Administrador, en pestañas; cada una guarda lo suyo. */
export function WorkshopPage({ workshop, tab, onTab }: { workshop: Workshop; tab: WorkshopTab; onTab: (tab: WorkshopTab) => void }) {
  return (
    <div className="grid min-w-0 gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Taller</h1>
      <Tabs value={tab} onValueChange={(t) => onTab(t as WorkshopTab)} activationMode="manual" className="min-w-0">
        <TabsList aria-label="Secciones de Taller">
          <TabsTrigger value="details">Datos</TabsTrigger>
          <TabsTrigger value="accounts">Cuentas</TabsTrigger>
          <TabsTrigger value="invoicing">Facturación</TabsTrigger>
          <TabsTrigger value="appearance">Apariencia</TabsTrigger>
          <TabsTrigger value="import">Importar</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="min-w-0 max-sm:pb-24">
          <DetailsForm workshop={workshop} />
        </TabsContent>
        <TabsContent value="accounts" className="min-w-0">
          <AccountsCard />
        </TabsContent>
        <TabsContent value="invoicing" className="min-w-0">
          <CertificateCard />
        </TabsContent>
        <TabsContent value="appearance" className="min-w-0 max-sm:pb-24">
          <AppearanceCard workshop={workshop} logo={<LogoSection workshop={workshop} />} />
        </TabsContent>
        <TabsContent value="import" className="min-w-0">
          <ImportSection />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Datos del taller: salen en la cotización y dan los valores de costumbre (tarifa por hora). */
function DetailsForm({ workshop }: { workshop: Workshop }) {
  const save = useSaveWorkshop()
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<WorkshopSettingsFormValues, unknown, WorkshopSettingsInput>({
    resolver: zodResolver(workshopSettingsSchema),
    values: toFormValues(workshop),
  })

  const { leaveDialog } = useUnsavedChanges(isDirty, { includeSearch: true })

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
    <form onSubmit={onSubmit} noValidate>
      {leaveDialog}
      <Card className="gap-0 py-0">
        <SettingsSection title="Datos del taller" description="Salen en tus cotizaciones y órdenes.">
          <div className="grid gap-4 sm:grid-cols-2">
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
            <Field id="email" label="Correo (opcional)" error={errors.email?.message}>
              <Input type="email" inputMode="email" autoComplete="off" {...input('email')} />
            </Field>
          </div>
        </SettingsSection>
        <SettingsSection title="Para facturar" description="Como en la constancia fiscal del taller.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="rfc" label="RFC (opcional)" error={errors.rfc?.message}>
              <Input autoComplete="off" className="uppercase" {...input('rfc')} />
            </Field>
            <Field id="postalCode" label="Código postal (opcional)" error={errors.postalCode?.message}>
              <Input inputMode="numeric" autoComplete="off" maxLength={5} {...input('postalCode')} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="legalName" label="Nombre o razón social (opcional)" error={errors.legalName?.message}>
                <Input autoComplete="off" className="uppercase" {...input('legalName')} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field id="taxRegime" label="Régimen fiscal (opcional)" error={errors.taxRegime?.message}>
                <NativeSelect {...input('taxRegime')}>
                  <option value="">Sin elegir</option>
                  <TaxRegimeOptions rfc={watch('rfc')} value={watch('taxRegime')} />
                </NativeSelect>
              </Field>
            </div>
          </div>
        </SettingsSection>
        <SettingsSection title="Cotizaciones" description="Escribe los precios sin IVA.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="laborRate" label="Mano de obra por hora" error={errors.laborRate?.message}>
              <Input inputMode="decimal" autoComplete="off" {...input('laborRate')} />
            </Field>
            <Field id="quoteValidityDays" label="Días que vale la cotización" error={errors.quoteValidityDays?.message}>
              <Input inputMode="numeric" autoComplete="off" {...input('quoteValidityDays')} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="quoteTerms" label="Condiciones al pie (opcional)" error={errors.quoteTerms?.message}>
                <Textarea rows={4} placeholder="Precios sujetos a cambio sin previo aviso…" {...input('quoteTerms')} />
              </Field>
            </div>
          </div>
        </SettingsSection>
        <SaveBar label="Guardar datos" dirty={isDirty} saving={isSubmitting} onDiscard={() => reset()} />
      </Card>
    </form>
  )
}

/** El logo se guarda al subirlo, no con el botón de la pestaña. */
function LogoSection({ workshop }: { workshop: Workshop }) {
  const upload = useUploadLogo()
  const remove = useRemoveLogo()
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  async function onFile(file: File | undefined) {
    if (!file) return
    setError(null)
    const logo = await prepareLogo(file).catch(() => null)
    if (!logo) return setError('No se pudo leer esa imagen: prueba con un PNG o JPG.')
    try {
      await upload.mutateAsync(logo)
      toast.success('Logo actualizado')
    } catch (err) {
      setError(readApiError(err).message)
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
    <SettingsSection title="Logo" description="Sale en todos los PDFs. Se guarda al subirlo.">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-48 items-center justify-center rounded-md bg-muted">
          {workshop.logoUpdatedAt ? (
            <img src={logoUrl(workshop.logoUpdatedAt)} alt="Logo del taller" className="max-h-20 max-w-44 rounded bg-white object-contain p-1" />
          ) : (
            <span className="text-sm text-muted-foreground">Sin logo</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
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
        {error ? (
          <p role="alert" className="w-full text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </SettingsSection>
  )
}
